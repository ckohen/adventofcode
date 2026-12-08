export const useRawInput = false;

function step(input: string, stepNumber: number, offset = 0) {
	const copySlice = input.slice(stepNumber - 1 - offset, stepNumber * 2 - 1 - offset);
	let output = input;
	for (let i = copySlice.length - 1; i >= 0; i--) {
		output += copySlice[i];
	}
	return output;
}

function charAtExpanded(seed: string, index: number): string {
	while (index >= seed.length) {
		const distancePastSeed = index - seed.length;
		let step = Math.floor((Math.sqrt(1 + 8 * distancePastSeed) - 1) / 2) + 1;

		// Correct for any rounding in sqrt.
		while (seed.length + (step * (step + 1)) / 2 <= index) step++;
		while (step > 1 && seed.length + ((step - 1) * step) / 2 > index) step--;

		const previousLength = seed.length + ((step - 1) * step) / 2;
		index = 2 * step - 2 - (index - previousLength);
	}

	return seed[index]!;
}

export async function part1(lines: string[]) {
	const [seed, startRaw, lengthRaw] = lines.map((line) => line.split(':')[1]?.trimStart()) as [string, string, string];
	const start = Number(startRaw);
	const length = Number(lengthRaw);
	const neededLength = start + length;
	let word = seed;
	let stepNumber = 1;
	while (word.length < neededLength) {
		word = step(word, stepNumber);
		stepNumber++;
	}
	return word.slice(start - 1, start + length - 1);
}

export async function part2(lines: string[]) {
	const [seed, startRaw, lengthRaw] = lines.map((line) => line.split(':')[1]?.trimStart()) as [string, string, string];
	const start = Number(startRaw) + 100000000000000;
	const length = Number(lengthRaw);
	let word = '';
	for (let indexOffset = 0; indexOffset < length; indexOffset++) {
		word += charAtExpanded(seed, start - 1 + indexOffset);
	}
	return word;
}
