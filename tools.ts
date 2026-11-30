import type { Interface } from "node:readline/promises";
import type { ChatCompletionTool } from "openai/resources/chat/completions";

import { getLatestRates, getCabTypes } from "./database.js";
import type { ToolArguments, TurnState } from "./types.js";

// ======================================================
// Tool definitions (what the AI is allowed to request)
// ======================================================

export const tools: ChatCompletionTool[] = [
    {
        type: "function",
        function: {
            name: "getLatestRates",
            description:
                "Fetch the latest base fare and per-kilometre rate for a cab category from the local SQLite database. You MUST call this before calculateFare.",
            parameters: {
                type: "object",
                properties: {
                    cabType: {
                        type: "string",
                        description: "Cab category: Economy, Business, or SUV."
                    }
                },
                required: ["cabType"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "calculateFare",
            description:
                "Calculate the cab fare using the distance and rates returned by getLatestRates. Call getLatestRates first.",
            parameters: {
                type: "object",
                properties: {
                    distanceKm: {
                        type: "number",
                        description: "Journey distance in kilometres."
                    },
                    baseFare: {
                        type: "number",
                        description: "Base fare returned by getLatestRates."
                    },
                    ratePerKm: {
                        type: "number",
                        description: "Per-kilometre rate returned by getLatestRates."
                    }
                },
                required: ["distanceKm", "baseFare", "ratePerKm"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "getCabTypes",
            description: "Get the available cab categories from the local database.",
            parameters: {
                type: "object",
                properties: {}
            }
        }
    },
    {
        type: "function",
        function: {
            name: "askUserToChoose",
            description:
                "Ask the user to provide ONE missing piece of information needed for a fare calculation. Only use this when the user wants a fare and the cab category or the distance is missing.",
            parameters: {
                type: "object",
                properties: {
                    field: {
                        type: "string",
                        enum: ["cabType", "distance"],
                        description:
                            "Which information is missing: cabType (cab category) or distance (journey distance)."
                    },
                    question: {
                        type: "string",
                        description: "The clarification question to ask the user."
                    }
                },
                required: ["field", "question"]
            }
        }
    }
];

// Before retrieving rates, the AI can request getLatestRates or getCabTypes.
export const toolsBeforeRates = tools.filter(
    tool =>
        tool.type === "function" &&
        tool.function.name !== "calculateFare"
);

// After retrieving rates, the AI can request calculateFare or getCabTypes.
export const toolsAfterRates = tools.filter(
    tool =>
        tool.type === "function" &&
        tool.function.name !== "getLatestRates"
);

// ======================================================
// Tool implementations
// ======================================================

// Calculate fare using the supplied distance and database rates.
function calculateFare(
    distanceKm: number,
    baseFare: number,
    ratePerKm: number
): number {
    return baseFare + (distanceKm * ratePerKm);
}

// Show a menu for a clarification question and read the user's answer.
async function askUserToChoose(
    question: unknown,
    field: unknown,
    rl: Interface
): Promise<{ selectedOption: string; isCustom: boolean }> {

    // Validate the question.
    if (
        typeof question !== "string" ||
        !question.trim()
    ) {
        throw new Error(
            "Missing or invalid clarification question."
        );
    }

    // Generate the options in TypeScript.
    // The AI does not provide these options anymore.
    let options: string[];

    // Whether the user may type their own answer ("Other" option).
    // Cab categories must come from the database, so Other is disabled there.
    let allowOther = true;

    // The AI states which information is missing. The options are chosen
    // from this field, not by guessing from the wording of the question.
    if (field === "cabType") {
        // Fetch actual available cab categories from SQLite.
        options = getCabTypes();

        // Users can only choose one of the available cab categories.
        allowOther = false;
    }

    else if (field === "distance") {
        // Predefined journey distances.
        options = [
            "5 km",
            "10 km",
            "20 km"
        ];
    }

    else {
        throw new Error(
            'Invalid field. Use "cabType" or "distance".'
        );
    }

    if (options.length === 0) {
        throw new Error(
            "No clarification options are available."
        );
    }

    // Display the clarification question.
    console.log(`\nChatbot: ${question}\n`);

    // Display numbered predefined options.
    options.forEach((option, index) => {
        console.log(`${index + 1}. ${option}`);
    });

    // Add exactly one Other option (only when custom answers are allowed).
    if (allowOther) {
        console.log(`${options.length + 1}. Other`);
    }

    // Highest valid menu number.
    const maxChoice = allowOther ? options.length + 1 : options.length;

    let selectedOption: string | null = null;
    let isCustom = false;

    // Keep asking until the user provides a valid answer.
    while (selectedOption === null) {

        const choice = await rl.question(
            "\nYou: Enter your choice: "
        );

        const selectedNumber = Number(choice.trim());

        // User selected one of the predefined options.
        if (
            Number.isInteger(selectedNumber) &&
            selectedNumber >= 1 &&
            selectedNumber <= options.length
        ) {
            selectedOption = options[selectedNumber - 1];
            isCustom = false;
        }

        // User selected Other.
        else if (
            allowOther &&
            Number.isInteger(selectedNumber) &&
            selectedNumber === options.length + 1
        ) {
            const customAnswer = await rl.question(
                "\nYou: Enter your required answer: "
            );

            if (customAnswer.trim()) {
                selectedOption = customAnswer.trim();
                isCustom = true;
            } else {
                console.log(
                    "\nPlease enter a non-empty answer."
                );
            }
        }

        // Invalid menu selection.
        else {
            console.log(
                `\nInvalid choice. Enter a number between 1 and ${maxChoice}.`
            );
        }
    }

    // The selected answer is sent back to the AI as the tool result.
    return {
        selectedOption: selectedOption,
        isCustom: isCustom
    };
}

// ======================================================
// Tool executor (identifies and runs the requested tool)
// ======================================================

export async function executeTool(
    functionName: string,
    args: ToolArguments,
    turn: TurnState,
    rl: Interface
): Promise<unknown> {

    switch (functionName) {

        case "getLatestRates": {

            if (typeof args.cabType !== "string") {
                throw new Error("Missing or invalid cabType");
            }

            // Fetch the latest rates from SQLite.
            const rates = getLatestRates(args.cabType);

            if (!rates) {
                throw new Error(
                    `No rates found for ${args.cabType}`
                );
            }

            // Store the actual database rates.
            turn.retrievedRates = {
                baseFare: rates.baseFare,
                ratePerKm: rates.ratePerKm
            };

            // Allow calculateFare in the next AI request.
            turn.ratesRetrieved = true;

            return rates;
        }

        case "calculateFare": {

            // Do not allow calculation before retrieving rates.
            if (!turn.ratesRetrieved || !turn.retrievedRates) {
                throw new Error(
                    "Rates must be retrieved before calculating the fare."
                );
            }

            // Validate the distance supplied by the AI.
            if (
                typeof args.distanceKm !== "number" ||
                !Number.isFinite(args.distanceKm) ||
                args.distanceKm <= 0
            ) {
                throw new Error(
                    "Distance must be a positive number."
                );
            }

            // Use the actual database rates, not AI-supplied rates.
            return calculateFare(
                args.distanceKm,
                turn.retrievedRates.baseFare,
                turn.retrievedRates.ratePerKm
            );
        }

        case "getCabTypes":
            // Fetch available cab categories from SQLite.
            return getCabTypes();

        case "askUserToChoose":
            return askUserToChoose(args.question, args.field, rl);

        default:
            throw new Error(`Unknown tool: ${functionName}`);
    }
}