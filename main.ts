import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import { client, MODEL } from "./config.js";
import {
    toolsBeforeRates,
    toolsAfterRates,
    executeTool
} from "./tools.js";
import {
    messages,
    conversationState,
    buildMessagesForAI,
    manageConversationHistory
} from "./history.js";
import { showConversationHistory } from "./debug.js";
import type { ToolArguments, TurnState } from "./types.js";

async function main() {

    // Creating the terminal interface.
    const rl = createInterface({
        input: stdin,
        output: stdout
    });

    console.log("\nWelcome to the Cab Booking Chatbot!");
    console.log("Type 'exit' or 'quit' to end the conversation.");

    // Outer loop: keep accepting user messages until the user exits.
    while (true) {

        const userInput = await rl.question("\nYou: ");

        // Stop the chatbot when the user enters exit or quit.
        if (
            userInput.toLowerCase().trim() === "exit" ||
            userInput.toLowerCase().trim() === "quit"
        ) {
            console.log("\nChatbot: Goodbye!");
            break;
        }

        // Ignore empty input.
        if (!userInput.trim()) {
            continue;
        }

        // Add the user's message to conversation history.
        messages.push({
            role: "user",
            content: userInput
        });

        showConversationHistory(
            buildMessagesForAI(),
            "After adding USER message"
        );

        // State that belongs to the current user interaction.
        const turn: TurnState = {
            ratesRetrieved: false,
            retrievedRates: null
        };

        // Safety limit so the model cannot loop on tool calls forever.
        const MAX_TOOL_ROUNDS = 8;
        let toolRounds = 0;

        // Inner loop: handle AI responses and tool calls.
        while (true) {

            if (toolRounds >= MAX_TOOL_ROUNDS) {
                const giveUp =
                    "Sorry, I couldn't complete that request. Please try rephrasing it.";

                messages.push({ role: "assistant", content: giveUp });
                console.log("\nChatbot:", giveUp);
                break;
            }

            toolRounds++;

            const response = await client.chat.completions.create({
                model: MODEL,
                messages: buildMessagesForAI(),
                tools: turn.ratesRetrieved ? toolsAfterRates : toolsBeforeRates,
                tool_choice: "auto"
            });

            // Extract the assistant response and any requested tools.
            const assistantMessage = response.choices[0].message;
            const toolCalls = assistantMessage.tool_calls;

            // If there are no tool calls, the AI has provided its response.
            if (!toolCalls || toolCalls.length === 0) {

                messages.push(assistantMessage);

                console.log("\nChatbot:", assistantMessage.content);

                showConversationHistory(
                    buildMessagesForAI(),
                    "After adding final assistant response"
                );

                break;
            }

            // Save the assistant's tool-call message in conversation history.
            messages.push(assistantMessage);

            showConversationHistory(
                buildMessagesForAI(),
                "After adding ASSISTANT tool-call message"
            );

            // Iterate over the requested tools.
            for (const toolCall of toolCalls) {

                if (toolCall.type !== "function") {
                    continue;
                }

                const functionName = toolCall.function.name;

                // Convert the AI's JSON arguments into a TypeScript object.
                const args = JSON.parse(
                    toolCall.function.arguments
                ) as ToolArguments;

                console.log("\nRequested tool:", functionName);
                console.log("Arguments:", args);

                // A failing tool returns an error to the model instead of
                // crashing the chatbot, so the model can recover.
                let result: unknown;

                try {
                    result = await executeTool(
                        functionName,
                        args,
                        turn,
                        rl
                    );
                } catch (error) {
                    // Let Ctrl+C still stop the program.
                    if (error instanceof Error && error.name === "AbortError") {
                        throw error;
                    }

                    result = {
                        error: error instanceof Error ? error.message : String(error)
                    };
                }

                console.log("\nTool result:", result);

                // tool_call_id connects this result to the assistant's request.
                messages.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    content: JSON.stringify(result)
                });

                showConversationHistory(
                    buildMessagesForAI(),
                    `After adding TOOL result: ${functionName}`
                );
            }
        }

        // The current user interaction is complete.
        // Now manage the conversation history.
        const historyResult = await manageConversationHistory(
            messages,
            conversationState.summary
        );

        // Update the stored summary.
        conversationState.summary = historyResult.summary;

        // Replace old messages with the recent messages.
        messages.splice(
            0,
            messages.length,
            ...historyResult.recentMessages
        );

        showConversationHistory(
            buildMessagesForAI(),
            "After conversation history management"
        );
    }

    rl.close();
}

main().catch((error) => {
    console.error("Chatbot error:", error);
});