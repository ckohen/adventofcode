export const useRawInput = false;

function getShortestCostInstructionSet(barcode: string) {
	let instructionLength = 1;
	while (instructionLength < barcode.length) {
		const instructions: string[] = [];
		let didBreak = false;
		for (const [index, char] of barcode.split('').entries()) {
			if (char === '?') continue;
			const instructionIndex = index % instructionLength;
			if (instructions[instructionIndex] === undefined) {
				instructions[instructionIndex] = char;
				continue;
			} else if (instructions[instructionIndex] === char) {
				continue;
			}
			didBreak = true;
			break;
		}

		if (!didBreak) {
			return instructionLength;
		}
		instructionLength++;
	}
	return instructionLength;
}

export async function part1(lines: string[]) {
	return lines.map((line) => getShortestCostInstructionSet(line)).reduce((a, b) => a + b, 0);
}

export async function part2(lines: string[]) {
	return getShortestCostInstructionSet(lines.join(''));
}
