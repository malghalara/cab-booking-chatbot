# Cab Booking Chatbot

A terminal-based AI-powered cab booking chatbot built using TypeScript, Node.js, Groq API, and SQLite. It understands fare requests, retrieves the latest cab rates from a local database, and calculates journey fares.

## Features

- Natural-language fare requests.
- Supports Economy, Business, and SUV categories.
- Retrieves the latest cab rates from SQLite.
- Calculates fares using a calculator tool.
- Asks clarification questions when information is missing.
- Provides selectable options and accepts custom answers.
- Maintains and summarizes conversation history.

## Technologies

- TypeScript
- Node.js
- Groq API (OpenAI-compatible API)
- OpenAI SDK
- SQLite (`better-sqlite3`)
- dotenv
- tsx

## Setup

**1. Clone the repository**

```bash
git clone <your-repository-url>
cd cab-booking-chatbot
```

**2. Install dependencies**

```bash
npm install
```

**3. Configure environment variables**

Create a `.env` file in the project root:

```env
GROQ_API_KEY=your_groq_api_key
```

**4. Run the chatbot**

```bash
npm run dev
```

## Database

The application uses a local SQLite database (`cab-rates.db`) to store cab rates.

| Cab Type | Base Fare | Rate per KM |
|---|---:|---:|
| Economy | Rs. 100 | Rs. 50 |
| Business | Rs. 200 | Rs. 80 |
| SUV | Rs. 300 | Rs. 100 |

## How It Works

1. The user enters a fare request.
2. The AI identifies the cab type and journey distance.
3. The chatbot asks for missing information when necessary.
4. The application retrieves the latest rates from SQLite.
5. The calculator tool calculates the fare.
6. The AI presents the final fare.

**Fare Formula:**

```text
Total Fare = Base Fare + (Distance × Rate Per KM)
```

## Available Tools

- `getLatestRates` – Retrieves the latest cab rates.
- `getCabTypes` – Retrieves available cab categories.
- `askUserToChoose` – Asks clarification questions with selectable options.
- `calculateFare` – Calculates the journey fare.