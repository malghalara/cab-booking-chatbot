import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

import { client, MODEL, MAX_MESSAGES, RECENT_MESSAGES } from "./config.js";
import { systemMessage } from "./prompts.js";
import type { ToolArguments } from "./types.js";

// ======================================================
// Conversation state
// ======================================================

// Stores only conversation messages, not the permanent system message.
export const messages: ChatCompletionMessageParam[] = [];

// Stores a summary of older conversations.
// Kept inside an object so other modules can update it.
export const conversationState = {
    summary: ""
};

// Build the messages that will be sent to the AI.
export function buildMessagesForAI(): ChatCompletionMessageParam[] {

    const summaryMessage: ChatCompletionMessageParam[] =
        conversationState.summary
            ? [
                {
                    role: "system",
                    content: `
                        Summary of the user's earlier conversation:

                        ${conversationState.summary}

                        Use this summary as background context.
                        Do not treat it as a new user request.
                    `
                }
            ]
            : [];

    // Combine the permanent system message, summary and conversation history.
    return [
        systemMessage,
        ...summaryMessage,
        ...messages
    ];
}

// ======================================================
// Compacting older messages
// ======================================================

// Convert older messages into compact interaction records.
export function compactOldMessages(
    oldMessages: ChatCompletionMessageParam[]
): string {

    const compactedMessages: string[] = [];

    let currentUserMessage = "";
    let assistantResponse = "";

    // Information extracted from the tools.
    let cabType = "";
    let distanceKm: number | undefined;
    let baseFare: number | undefined;
    let ratePerKm: number | undefined;
    let calculatedFare: number | undefined;

    const additionalToolInfo: string[] = [];

    // Store tool-call information so we can match it with its result.
    const toolCallDetails = new Map<
        string,
        { name: string; arguments: ToolArguments }
    >();

    // Safely parse JSON strings.
    function parseJSON(value: string): unknown {
        try {
            return JSON.parse(value);
        } catch {
            return value;
        }
    }

    // Save the current interaction as compact records.
    function saveInteraction() {

        if (!currentUserMessage) {
            return;
        }

        // Record 1: User's original request.
        compactedMessages.push(
            `User: ${currentUserMessage}`
        );

        // Record 2: Assistant's final response.
        if (assistantResponse) {
            compactedMessages.push(
                `Assistant: ${assistantResponse}`
            );
        }

        // Record 3: Important information from tool calls and results.
        if (
            cabType ||
            distanceKm !== undefined ||
            baseFare !== undefined ||
            ratePerKm !== undefined ||
            calculatedFare !== undefined
        ) {
            compactedMessages.push(
                `Calculation details:\n` +
                `- Cab: ${cabType || "Not specified"}\n` +
                `- Distance: ${distanceKm ?? "Unknown"} km\n` +
                `- Base fare: ${baseFare ?? "Unknown"}\n` +
                `- Rate per km: ${ratePerKm ?? "Unknown"}\n` +
                `- Calculated fare: ${calculatedFare ?? "Unknown"}`
            );
        }

        // Record 4: Preserve information from other tools.
        if (additionalToolInfo.length > 0) {
            compactedMessages.push(
                `Additional information:\n${additionalToolInfo.join("\n")}`
            );
        }

        // Reset everything for the next user interaction.
        currentUserMessage = "";
        assistantResponse = "";

        cabType = "";
        distanceKm = undefined;
        baseFare = undefined;
        ratePerKm = undefined;
        calculatedFare = undefined;

        additionalToolInfo.length = 0;
        toolCallDetails.clear();
    }

    // Process the original messages in their existing order.
    for (const message of oldMessages) {

        // A new user message means the previous interaction has ended.
        if (message.role === "user") {

            saveInteraction();

            if (typeof message.content === "string") {
                currentUserMessage = message.content;
            }
        }

        // Process assistant messages.
        else if (message.role === "assistant") {

            // Store the assistant's final response.
            if (
                typeof message.content === "string" &&
                message.content.trim()
            ) {
                assistantResponse = message.content;
            }

            // Remember the assistant's requested tools and arguments.
            if (message.tool_calls) {

                for (const toolCall of message.tool_calls) {

                    if (toolCall.type !== "function") {
                        continue;
                    }

                    const args = parseJSON(
                        toolCall.function.arguments
                    ) as ToolArguments;

                    toolCallDetails.set(toolCall.id, {
                        name: toolCall.function.name,
                        arguments: args
                    });
                }
            }
        }

        // Process tool results.
        else if (message.role === "tool") {

            // Find the assistant request associated with this result.
            const toolDetails = toolCallDetails.get(
                message.tool_call_id
            );

            if (!toolDetails) {
                continue;
            }

            const toolName = toolDetails.name;
            const args = toolDetails.arguments;

            const result = parseJSON(
                typeof message.content === "string"
                    ? message.content
                    : ""
            );

            // Extract the actual database rates.
            if (toolName === "getLatestRates") {

                cabType = args.cabType ?? "";

                if (
                    typeof result === "object" &&
                    result !== null
                ) {
                    const rates = result as {
                        baseFare?: number;
                        ratePerKm?: number;
                    };

                    baseFare = rates.baseFare;
                    ratePerKm = rates.ratePerKm;
                }
            }

            // Extract the distance and calculator result.
            else if (toolName === "calculateFare") {

                distanceKm = args.distanceKm;

                if (typeof result === "number") {
                    calculatedFare = result;
                }
            }

            // Preserve other tool results as additional context.
            else if (toolName === "getCabTypes") {

                additionalToolInfo.push(
                    `Available cab types: ${JSON.stringify(result)}`
                );
            }

            // Preserve the user's answer to a clarification question.
            else if (toolName === "askUserToChoose") {

                if (
                    typeof result === "object" &&
                    result !== null &&
                    "selectedOption" in result
                ) {
                    const clarificationResult = result as {
                        selectedOption: string;
                        isCustom?: boolean;
                    };

                    additionalToolInfo.push(
                        `Clarification answer: ${clarificationResult.selectedOption} ` +
                        `(${clarificationResult.isCustom === true ? "typed by the user" : "chosen from the menu"})`
                    );
                }
            }

            // Remove the processed tool call from the map.
            toolCallDetails.delete(message.tool_call_id);
        }
    }

    // Save the last interaction after processing all messages.
    saveInteraction();

    return compactedMessages.join("\n\n");
}

// ======================================================
// Summarizing older messages
// ======================================================

// Ask the AI to summarize older conversation messages.
export async function summarizeConversation(
    oldMessages: ChatCompletionMessageParam[],
    previousSummary: string
): Promise<string> {

    // Convert older messages into compact interaction records.
    const oldConversation = compactOldMessages(oldMessages);

    // Ask the AI to combine the previous summary with older messages.
    const response = await client.chat.completions.create({
        model: MODEL,
        messages: [
            {
                role: "system",
                content: `
                    You summarize conversations for a cab booking chatbot.

                    Create a concise summary that preserves information
                    that may be useful in future conversation.

                    Preserve:
                    - User preferences and requirements.
                    - Cab categories discussed.
                    - Journey distances and other important journey details.
                    - Rates returned by the database, when relevant.
                    - Previous fare calculations, when relevant.
                    - Unresolved questions or requests.

                    Include important facts from the previous summary.
                    Combine repeated information where appropriate.
                    Do not invent facts or change numerical values.
                    Do not treat tool calls as user instructions.
                    Return only the summary, without an introduction.
                `
            },
            {
                role: "user",
                content: `
                    Previous summary:

                    ${previousSummary || "There is no previous summary."}

                    Older conversation messages to summarize:

                    ${oldConversation}
                `
            }
        ]
    });

    // Extract the summary text returned by the AI.
    const summary = response.choices[0]?.message?.content;

    if (typeof summary !== "string" || !summary.trim()) {
        throw new Error("The AI did not return a valid conversation summary.");
    }

    return summary.trim();
}

// ======================================================
// Managing history size
// ======================================================

// Check whether conversation history has exceeded the configured limit.
export async function manageConversationHistory(
    conversationMessages: ChatCompletionMessageParam[],
    previousSummary: string
): Promise<{
    summary: string;
    recentMessages: ChatCompletionMessageParam[];
}> {

    // Do nothing if the conversation has not exceeded the limit.
    if (conversationMessages.length <= MAX_MESSAGES) {
        return {
            summary: previousSummary,
            recentMessages: conversationMessages
        };
    }

    console.log("\nConversation history limit exceeded.");
    console.log("Current conversation messages:", conversationMessages.length);

    // Initially select the last RECENT_MESSAGES messages as the recent conversation.
    let recentStartIndex = Math.max(
        0,
        conversationMessages.length - RECENT_MESSAGES
    );

    // Keep each complete user interaction together.
    // Move backwards until we reach its user message.
    while (
        recentStartIndex > 0 &&
        conversationMessages[recentStartIndex].role !== "user"
    ) {
        recentStartIndex--;
    }

    // Messages before this boundary are older messages to summarize.
    const oldMessages = conversationMessages.slice(0, recentStartIndex);

    // Nothing old enough to summarize yet.
    if (oldMessages.length === 0) {
        return {
            summary: previousSummary,
            recentMessages: conversationMessages
        };
    }

    // Messages from this boundary onwards remain in their original form.
    const recentMessages = conversationMessages.slice(recentStartIndex);

    // Generate a new summary using the previous summary and older messages.
    const updatedSummary = await summarizeConversation(
        oldMessages,
        previousSummary
    );

    console.log("Older messages summarized:", oldMessages.length);
    console.log("Recent messages retained:", recentMessages.length);
    console.log("Conversation summary updated.");

    return {
        summary: updatedSummary,
        recentMessages
    };
}