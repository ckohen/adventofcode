export const useRawInput = false;

const enum Tile {
	Obstruction = '#',
	Damaged = '.',
	Vertical = '|',
	Horizontal = '-',
	Corner1 = 'F',
	Corner2 = '7',
	Corner3 = 'L',
	Corner4 = 'J',
}

const blockedAboveTiles = [Tile.Obstruction, Tile.Corner3, Tile.Corner4, Tile.Horizontal, undefined] as (
	Tile | undefined
)[];
const blockedBelowTiles = [Tile.Obstruction, Tile.Corner1, Tile.Corner2, Tile.Horizontal, undefined] as (
	Tile | undefined
)[];
const blockedLeftTiles = [Tile.Obstruction, Tile.Corner2, Tile.Corner4, Tile.Vertical, undefined] as (
	Tile | undefined
)[];
const blockedRightTiles = [Tile.Obstruction, Tile.Corner1, Tile.Corner3, Tile.Vertical, undefined] as (
	Tile | undefined
)[];

const cantAboveTiles = new Set([Tile.Vertical, Tile.Corner3, Tile.Corner4]);
const cantBelowTiles = new Set([Tile.Vertical, Tile.Corner1, Tile.Corner2]);
const cantLeftTiles = new Set([Tile.Horizontal, Tile.Corner2, Tile.Corner4]);
const cantRightTiles = new Set([Tile.Horizontal, Tile.Corner1, Tile.Corner3]);

const requiredAboveTiles = [Tile.Vertical, Tile.Corner1, Tile.Corner2] as (Tile | undefined)[];
const requiredBelowTiles = [Tile.Vertical, Tile.Corner3, Tile.Corner4] as (Tile | undefined)[];
const requiredLeftTiles = [Tile.Horizontal, Tile.Corner1, Tile.Corner3] as (Tile | undefined)[];
const requiredRightTiles = [Tile.Horizontal, Tile.Corner2, Tile.Corner4] as (Tile | undefined)[];

const mustAboveTiles = new Set([Tile.Vertical, Tile.Corner3, Tile.Corner4]);
const mustBelowTiles = new Set([Tile.Vertical, Tile.Corner1, Tile.Corner2]);
const mustLeftTiles = new Set([Tile.Horizontal, Tile.Corner2, Tile.Corner4]);
const mustRightTiles = new Set([Tile.Horizontal, Tile.Corner1, Tile.Corner3]);

type Direction = 'up' | 'right' | 'down' | 'left';

const directions: Direction[] = ['up', 'right', 'down', 'left'];
const delta: Record<Direction, [row: number, col: number]> = {
	up: [-1, 0],
	right: [0, 1],
	down: [1, 0],
	left: [0, -1],
};
const opposite: Record<Direction, Direction> = {
	up: 'down',
	right: 'left',
	down: 'up',
	left: 'right',
};
const openings: Record<Tile, readonly Direction[]> = {
	[Tile.Obstruction]: [],
	[Tile.Damaged]: [],
	[Tile.Vertical]: ['up', 'down'],
	[Tile.Horizontal]: ['left', 'right'],
	[Tile.Corner1]: ['right', 'down'],
	[Tile.Corner2]: ['down', 'left'],
	[Tile.Corner3]: ['up', 'right'],
	[Tile.Corner4]: ['up', 'left'],
};

const pipeTiles = [
	Tile.Vertical,
	Tile.Horizontal,
	Tile.Corner1,
	Tile.Corner2,
	Tile.Corner3,
	Tile.Corner4,
];

function regenerateTraces(board: Tile[][]) {
	let modified = false;

	for (let row = 0; row < board.length; row++) {
		const fullRow = board[row]!;
		for (let col = 0; col < fullRow.length; col++) {
			if (fullRow[col] !== Tile.Damaged) continue;
			let possibilities = new Set(pipeTiles);

			if (!board[row - 1] || blockedAboveTiles.includes(board[row - 1]![col])) {
				possibilities = possibilities.difference(cantAboveTiles);
			} else if (requiredAboveTiles.includes(board[row - 1]![col])) {
				possibilities = possibilities.intersection(mustAboveTiles);
			}

			if (!board[row + 1] || blockedBelowTiles.includes(board[row + 1]![col])) {
				possibilities = possibilities.difference(cantBelowTiles);
			} else if (requiredBelowTiles.includes(board[row + 1]![col])) {
				possibilities = possibilities.intersection(mustBelowTiles);
			}

			if (blockedLeftTiles.includes(fullRow[col - 1])) {
				possibilities = possibilities.difference(cantLeftTiles);
			} else if (requiredLeftTiles.includes(fullRow[col - 1])) {
				possibilities = possibilities.intersection(mustLeftTiles);
			}

			if (blockedRightTiles.includes(fullRow[col + 1])) {
				possibilities = possibilities.difference(cantRightTiles);
			} else if (requiredRightTiles.includes(fullRow[col + 1])) {
				possibilities = possibilities.intersection(mustRightTiles);
			}

			if (possibilities.size === 1) {
				fullRow[col] = possibilities.values().next().value!;
				modified = true;
			}
		}
	}

	return { board, modified };
}

const directionBits: Record<Direction, number> = {
	up: 1,
	right: 2,
	down: 4,
	left: 8,
};
const optionOpeningMasks = [
	...pipeTiles.map((tile) => openings[tile].reduce((mask, direction) => mask | directionBits[direction], 0)),
	0,
];
const obstacleOption = pipeTiles.length;
const obstacleDomain = 1 << obstacleOption;
const allPipeOptions = (1 << pipeTiles.length) - 1;

function neighborIndex(index: number, direction: Direction, width: number, height: number) {
	const row = Math.floor(index / width);
	const col = index % width;
	switch (direction) {
		case 'up':
			return row > 0 ? index - width : -1;
		case 'right':
			return col + 1 < width ? index + 1 : -1;
		case 'down':
			return row + 1 < height ? index + width : -1;
		case 'left':
			return col > 0 ? index - 1 : -1;
	}
}

function initialDomains(board: Tile[][]) {
	const width = board[0]!.length;
	const domains = new Uint8Array(board.length * width);
	const optionByTile = new Map(pipeTiles.map((tile, index) => [tile, index] as const));

	for (let row = 0; row < board.length; row++) {
		for (let col = 0; col < width; col++) {
			const tile = board[row]![col]!;
			const index = row * width + col;
			if (tile === Tile.Obstruction) {
				domains[index] = obstacleDomain;
			} else if (tile === Tile.Damaged) {
				domains[index] = allPipeOptions;
			} else {
				domains[index] = 1 << optionByTile.get(tile)!;
			}
		}
	}

	return domains;
}

function propagateDomains(domains: Uint8Array, width: number, height: number, changedIndex?: number) {
	const queue: number[] = [];
	const queued = new Uint8Array(domains.length);
	const enqueue = (index: number) => {
		if (index >= 0 && !queued[index]) {
			queued[index] = 1;
			queue.push(index);
		}
	};

	if (changedIndex === undefined) {
		for (let index = 0; index < domains.length; index++) enqueue(index);
	} else {
		enqueue(changedIndex);
		for (const direction of directions) {
			enqueue(neighborIndex(changedIndex, direction, width, height));
		}
	}

	for (let head = 0; head < queue.length; head++) {
		const index = queue[head]!;
		queued[index] = 0;
		let domain = domains[index]!;
		if (domain === obstacleDomain) continue;
		if (domain === 0) return false;

		for (const direction of directions) {
			const neighbor = neighborIndex(index, direction, width, height);
			const neighborDomain = neighbor < 0 ? obstacleDomain : domains[neighbor]!;
			const directionBit = directionBits[direction];
			const oppositeBit = directionBits[opposite[direction]];
			let revisedDomain = domain;

			for (let option = 0; option < pipeTiles.length; option++) {
				const optionBit = 1 << option;
				if ((domain & optionBit) === 0) continue;
				const opens = (optionOpeningMasks[option]! & directionBit) !== 0;
				let supported = false;

				for (let neighborOption = 0; neighborOption <= obstacleOption; neighborOption++) {
					if ((neighborDomain & (1 << neighborOption)) === 0) continue;
					const neighborOpens =
						(optionOpeningMasks[neighborOption]! & oppositeBit) !== 0;
					if (opens === neighborOpens) {
						supported = true;
						break;
					}
				}

				if (!supported) revisedDomain &= ~optionBit;
			}

			if (revisedDomain === 0) return false;
			if (revisedDomain !== domain) {
				domain = revisedDomain;
				domains[index] = domain;
				for (const neighborDirection of directions) {
					enqueue(neighborIndex(index, neighborDirection, width, height));
				}
			}
		}
	}

	return true;
}

function countOptions(domain: number) {
	let count = 0;
	for (let option = 0; option < pipeTiles.length; option++) {
		if (domain & (1 << option)) count++;
	}
	return count;
}

function domainCanOpen(domain: number, direction: Direction) {
	for (let option = 0; option < pipeTiles.length; option++) {
		if (domain & (1 << option)) {
			if (optionOpeningMasks[option]! & directionBits[direction]) return true;
		}
	}
	return false;
}

function domainMustOpen(domain: number, direction: Direction) {
	let foundOption = false;
	for (let option = 0; option < pipeTiles.length; option++) {
		if (domain & (1 << option)) {
			foundOption = true;
			if ((optionOpeningMasks[option]! & directionBits[direction]) === 0) return false;
		}
	}
	return foundOption;
}

function hasPotentialSingleLoop(domains: Uint8Array, width: number, height: number) {
	const liveCount = domains.reduce((count, domain) => count + (domain === obstacleDomain ? 0 : 1), 0);
	let start = -1;
	for (let index = 0; index < domains.length; index++) {
		if (domains[index] !== obstacleDomain) {
			start = index;
			break;
		}
	}
	if (start < 0) return false;

	const queue = [start];
	const visited = new Uint8Array(domains.length);
	visited[start] = 1;
	let reached = 0;

	for (let head = 0; head < queue.length; head++) {
		const index = queue[head]!;
		reached++;
		let potentialDegree = 0;
		for (const direction of directions) {
			const neighbor = neighborIndex(index, direction, width, height);
			if (neighbor < 0 || domains[neighbor] === obstacleDomain) continue;
			if (
				!domainCanOpen(domains[index]!, direction) ||
				!domainCanOpen(domains[neighbor]!, opposite[direction])
			) {
				continue;
			}
			potentialDegree++;
			if (!visited[neighbor]) {
				visited[neighbor] = 1;
				queue.push(neighbor);
			}
		}
		if (potentialDegree < 2) return false;
	}

	return reached === liveCount;
}

function hasPrematureLoop(domains: Uint8Array, width: number, height: number) {
	const liveCount = domains.reduce((count, domain) => count + (domain === obstacleDomain ? 0 : 1), 0);
	const forcedOpen = new Uint8Array(domains.length);

	for (let index = 0; index < domains.length; index++) {
		if (domains[index] === obstacleDomain) continue;
		for (const direction of ['right', 'down'] as const) {
			const neighbor = neighborIndex(index, direction, width, height);
			if (neighbor < 0 || domains[neighbor] === obstacleDomain) continue;
			if (
				domainMustOpen(domains[index]!, direction) &&
				domainMustOpen(domains[neighbor]!, opposite[direction])
			) {
				forcedOpen[index] = forcedOpen[index]! | directionBits[direction];
				forcedOpen[neighbor] = forcedOpen[neighbor]! | directionBits[opposite[direction]];
			}
		}
	}

	const degrees = new Uint8Array(domains.length);
	for (let index = 0; index < domains.length; index++) {
		let mask = forcedOpen[index]!;
		while (mask) {
			degrees[index]!++;
			mask &= mask - 1;
		}
		if (degrees[index]! > 2) return true;
	}

	const visited = new Uint8Array(domains.length);
	for (let start = 0; start < domains.length; start++) {
		if (domains[start] === obstacleDomain || visited[start]) continue;
		const queue = [start];
		visited[start] = 1;
		let allDegreeTwo = true;

		for (let head = 0; head < queue.length; head++) {
			const index = queue[head]!;
			if (degrees[index] !== 2) allDegreeTwo = false;
			for (const direction of directions) {
				if ((forcedOpen[index]! & directionBits[direction]) === 0) continue;
				const neighbor = neighborIndex(index, direction, width, height);
				if (neighbor >= 0 && !visited[neighbor]) {
					visited[neighbor] = 1;
					queue.push(neighbor);
				}
			}
		}

		if (allDegreeTwo && queue.length < liveCount) return true;
	}

	return false;
}

function isSingleLoop(board: Tile[][]) {
	let startRow = -1;
	let startCol = -1;
	let pipeCount = 0;
	for (let row = 0; row < board.length; row++) {
		for (let col = 0; col < board[row]!.length; col++) {
			const tile = board[row]![col]!;
			if (tile === Tile.Damaged) return false;
			if (tile === Tile.Obstruction) continue;
			pipeCount++;
			if (startRow === -1) {
				startRow = row;
				startCol = col;
			}
		}
	}
	if (pipeCount === 0) return false;

	const visited = new Set<string>();
	let row = startRow;
	let col = startCol;
	let enteredFrom: Direction | undefined;

	while (true) {
		const key = `${row},${col}`;
		if (visited.has(key)) {
			return row === startRow && col === startCol && visited.size === pipeCount;
		}
		visited.add(key);

		const tile = board[row]![col]!;
		const exits = openings[tile];
		if (exits.length !== 2) return false;
		const exit = enteredFrom === undefined ? exits[0]! : exits.find((direction) => direction !== enteredFrom);
		if (!exit) return false;

		const [rowDelta, colDelta] = delta[exit];
		const nextRow = row + rowDelta;
		const nextCol = col + colDelta;
		const nextTile = board[nextRow]?.[nextCol];
		const nextSide = opposite[exit];
		if (!nextTile || !openings[nextTile].includes(nextSide)) return false;

		row = nextRow;
		col = nextCol;
		enteredFrom = nextSide;
	}
}

function boardFromDomains(domains: Uint8Array, width: number, height: number) {
	const board: Tile[][] = [];
	for (let row = 0; row < height; row++) {
		const fullRow: Tile[] = [];
		for (let col = 0; col < width; col++) {
			const domain = domains[row * width + col]!;
			if (domain === obstacleDomain) {
				fullRow.push(Tile.Obstruction);
				continue;
			}
			const option = pipeTiles.findIndex((_, index) => domain === 1 << index);
			if (option < 0) throw new Error('Tried to build a board with unresolved cells');
			fullRow.push(pipeTiles[option]!);
		}
		board.push(fullRow);
	}
	return board;
}

function findSingleLoop(board: Tile[][]): Tile[][] | undefined {
	const height = board.length;
	const width = board[0]!.length;
	if (board.some((row) => row.length !== width)) throw new Error('Expected a rectangular board');

	let blackCells = 0;
	let whiteCells = 0;
	for (let row = 0; row < height; row++) {
		for (let col = 0; col < width; col++) {
			if (board[row]![col] === Tile.Obstruction) continue;
			if ((row + col) % 2 === 0) blackCells++;
			else whiteCells++;
		}
	}
	if (blackCells !== whiteCells) return undefined;

	function search(domains: Uint8Array, changedIndex?: number): Tile[][] | undefined {
		if (!propagateDomains(domains, width, height, changedIndex)) return undefined;
		if (!hasPotentialSingleLoop(domains, width, height)) return undefined;
		if (hasPrematureLoop(domains, width, height)) return undefined;

		let branchIndex = -1;
		let fewestOptions = pipeTiles.length + 1;
		for (let index = 0; index < domains.length; index++) {
			const domain = domains[index]!;
			if (domain === obstacleDomain) continue;
			const optionCount = countOptions(domain);
			if (optionCount > 1 && optionCount < fewestOptions) {
				branchIndex = index;
				fewestOptions = optionCount;
			}
		}

		if (branchIndex < 0) {
			const completedBoard = boardFromDomains(domains, width, height);
			return isSingleLoop(completedBoard) ? completedBoard : undefined;
		}

		const domain = domains[branchIndex]!;
		for (let option = 0; option < pipeTiles.length; option++) {
			const optionBit = 1 << option;
			if ((domain & optionBit) === 0) continue;
			const nextDomains = domains.slice();
			nextDomains[branchIndex] = optionBit;
			const solution = search(nextDomains, branchIndex);
			if (solution) return solution;
		}

		return undefined;
	}

	return search(initialDomains(board));
}

function calculatePrintTime(board: Tile[][]) {
	let totalTime = 0;
	for (let row = 0; row < board.length; row++) {
		const fullRow = board[row]!;
		for (let col = 0; col < fullRow.length; col++) {
			const tile = fullRow[col]!;
			let baseTime = 0;
			switch (tile) {
				case Tile.Vertical:
					baseTime = 2;
					break;
				case Tile.Horizontal:
					baseTime = 3;
					break;
				case Tile.Corner1:
					baseTime = 5;
					break;
				case Tile.Corner2:
					baseTime = 7;
					break;
				case Tile.Corner3:
					baseTime = 11;
					break;
				case Tile.Corner4:
					baseTime = 13;
					break;
			}
			totalTime += baseTime * (1 + col * 1000 + row);
		}
	}
	return totalTime;
}

export async function part1(lines: string[]) {
	const board = lines.map((line) => line.split('')) as Tile[][];
	let { modified } = regenerateTraces(board);
	while (modified) {
		({ modified } = regenerateTraces(board));
	}
	return calculatePrintTime(board);
}

export async function part2(lines: string[]) {
	const board = lines.map((line) => line.split('')) as Tile[][];
	const solution = findSingleLoop(board);
	return solution ? calculatePrintTime(solution) : undefined;
}
