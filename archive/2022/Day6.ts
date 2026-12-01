export const useRawInput = false;

// The saved solution for this day implements part 2.
export function part2(inputLines: string[]) {
	const input = inputLines.join('\n');
	const charCount = 14;
	const lastChars: string[] = [...input.slice(0, charCount)];
	let startOfStream = charCount;

	for (startOfStream; startOfStream < input.length; startOfStream++) {
		if (new Set(lastChars).size === charCount) break;
		lastChars.shift();
		lastChars.push(input[startOfStream]!);
	}

	return startOfStream;
}
