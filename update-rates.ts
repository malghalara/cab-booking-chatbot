
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import {
    addCabRate,
    getLatestRates
} from "./database.js";

async function main() {

    const rl = createInterface({
        input: stdin,
        output: stdout
    });

    try {
        console.log("\nUpdate Cab Rates");

        const cabType = await rl.question(
            "Cab type (Economy, Business, SUV): "
        );

        const baseFareInput = await rl.question(
            "New base fare: "
        );

        const ratePerKmInput = await rl.question(
            "New rate per kilometre: "
        );

        const baseFare = Number(baseFareInput);
        const ratePerKm = Number(ratePerKmInput);

        addCabRate(cabType, baseFare, ratePerKm);

        console.log("\nNew rate added successfully!");

        console.log(
            "Latest rate:",
            getLatestRates(cabType)
        );

    } catch (error) {
        console.error("Could not update rates:", error);
    } finally {
        rl.close();
    }
}

main();
