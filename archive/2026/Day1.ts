export const useRawInput = false;

function createList(lines: string[]) {
	const resultMap = new Map<string, number>();
	for (const line of lines) {
		if (resultMap.has(line)) {
			resultMap.set(line, resultMap.get(line)! + 1);
		} else {
			resultMap.set(line, 1);
		}
	}

	return [...resultMap.entries()].sort((a, b) => b[1] - a[1]);
}

export async function part1(lines: string[]) {
	const resultArray = createList(lines);

	return (
		parseInt(resultArray[0]?.[0] || '0') * parseInt(resultArray[1]?.[0] || '0') * parseInt(resultArray[2]?.[0] || '0')
	);
}

export async function part2(lines: string[]) {
	const resultArray = createList(lines);
	return (
		parseInt(resultArray.at(-1)?.[0] || '0') *
		parseInt(resultArray.at(-2)?.[0] || '0') *
		parseInt(resultArray.at(-3)?.[0] || '0')
	);
}
