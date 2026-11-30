import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const apiKey = process.env.GROQ_API_KEY;
if (!apiKey) throw new Error("GROQ_API_KEY is missing");

export const client = new OpenAI({
    apiKey,
    baseURL: "https://api.groq.com/openai/v1"
});

export const MODEL = "openai/gpt-oss-120b";
export const MAX_MESSAGES = 20;
export const RECENT_MESSAGES = 10;