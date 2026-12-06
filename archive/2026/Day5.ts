export const useRawInput = false;

function calculateNextValue(currentValue: number, button: string) {
	if (button === 'bksp') {
		const backspaced = currentValue.toString(10).slice(0, -1);
		return backspaced === '' ? 0 : Number(backspaced);
	}

	if (button === 'oct') {
		return Number(currentValue.toString(8));
	}

	if (button.includes('->')) {
		const [replacee, replacer] = button.split('->') as [string, string];
		return Number(currentValue.toString(10).replaceAll(replacee, replacer));
	}

	if (button.startsWith('/') || button.startsWith('*')) {
		const num = Number(button.slice(1));
		return button.startsWith('/') ? Math.floor(currentValue / num) : currentValue * num;
	}

	const num = Number(button);
	return currentValue === 0 ? num : currentValue * 10 + num;
}

function calculatePossibilities(startingState: number, depth: number, buttons: string[]) {
	if (depth === 0) return new Set([startingState]);
	const reachable = new Set<number>();
	for (const button of buttons) {
		const nextState = calculateNextValue(startingState, button);
		reachable.add(nextState);
		const nextReachableSet = calculatePossibilities(nextState, depth - 1, buttons);
		for (const nextReachable of nextReachableSet) {
			reachable.add(nextReachable);
		}
	}
	return reachable;
}

function calculatePossibilitiesEndless(buttons: string[]) {
	const checkPositions = [0];
	const possiblePositions = new Set<number>();
	while (checkPositions.length) {
		const currentState = checkPositions.shift()!;
		for (const button of buttons) {
			const nextPosition = calculateNextValue(currentState, button);
			if (nextPosition.toString(10).length > 4) continue;
			if (possiblePositions.has(nextPosition)) continue;
			checkPositions.push(nextPosition);
			possiblePositions.add(nextPosition);
		}
	}
	return possiblePositions;
}

export async function part1(lines: string[]) {
	const buttons = lines
		.at(0)!
		.split(' ')
		.map((button) => button.slice(1, -1));
	return [...calculatePossibilities(0, 3, buttons)].reduce((a, b) => a + b, 0);
}

export async function part2(lines: string[]) {
	const buttons = lines
		.at(0)!
		.split(' ')
		.map((button) => button.slice(1, -1));
	return [...calculatePossibilitiesEndless(buttons)].reduce((a, b) => a + b, 0);
}
