export const useRawInput = false;

const waypointPattern = 'roygbv';

export async function part1(lines: string[]) {
	const program = lines[0]!;
	let distance = 0;
	for (const letter of program) {
		let currentWaypoint = waypointPattern.at(++distance % waypointPattern.length)!;
		while (letter !== currentWaypoint) {
			distance++;
			currentWaypoint = waypointPattern.at(distance % waypointPattern.length)!;
		}
	}
	return distance;
}

export async function part2(lines: string[]) {
	const originalProgram = lines[0]!;
	const foundLetters = new Set<string>();
	for (const letter of originalProgram) {
		foundLetters.add(letter);
		if (foundLetters.size === waypointPattern.length) {
			break;
		}
	}

	const count = originalProgram.length * 6 - 5;
	if (foundLetters.has('o')) {
		return count;
	}
	if (foundLetters.has('y')) {
		return count + 1;
	}
	if (foundLetters.has('g')) {
		return count + 2;
	}
	if (foundLetters.has('b')) {
		return count + 3;
	}
	if (foundLetters.has('v	')) {
		return count + 4;
	}
	if (foundLetters.has('r')) {
		return count + 5;
	}

	return 0;
}
