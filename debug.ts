import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

// Display conversation history in the terminal for debugging.
export function showConversationHistory(
    conversationMessages: ChatCompletionMessageParam[],
    event: string
) {

    console.log("\n======================================");
    console.log(`CONVERSATION HISTORY: ${event}`);
    console.log("======================================");
    console.log("Total messages:", conversationMessages.length);

    conversationMessages.forEach((message, index) => {

        console.log(`\nMessage ${index + 1}:`);
        console.log("Role:", message.role);

        if (message.role === "user") {
            console.log("Content:", message.content);
        }
        else if (message.role === "system") {
            console.log("Content:", message.content);
        }
        else if (message.role === "assistant") {
            console.log("Content:", message.content);

            if (message.tool_calls) {
                console.log("Tool calls:", message.tool_calls);
            }
        }
        else if (message.role === "tool") {
            console.log("Tool call ID:", message.tool_call_id);
            console.log("Result:", message.content);
        }
    });

    console.log("\n======================================\n");
}