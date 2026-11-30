// The arguments AI will return.
export type ToolArguments = {
    cabType?: string;
    distanceKm?: number;
    baseFare?: number;
    ratePerKm?: number;
    question?: string;
    field?: "cabType" | "distance";
};

// State that belongs to a single user interaction (one user message).
export type TurnState = {
    ratesRetrieved: boolean;
    retrievedRates: {
        baseFare: number;
        ratePerKm: number;
    } | null;
};