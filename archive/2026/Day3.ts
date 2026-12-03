export const useRawInput = false;

export async function part1(lines: string[]) {
	let squareCount = 0;
	const map = lines.map((line) => line.split(''));
	for (const [rowIndex, row] of map.entries()) {
		for (const [colIndex, col] of row.entries()) {
			if (col === '.') continue;
			const maxSquare = Math.min(map.length - rowIndex, row.length - colIndex);
			for (let squareSize = 1; squareSize < maxSquare; squareSize++) {
				if (row[colIndex + squareSize] !== '#') continue;
				if (map[rowIndex + squareSize]?.[colIndex] !== '#') continue;
				if (map[rowIndex + squareSize]?.[colIndex + squareSize] !== '#') continue;
				squareCount++;
			}
		}
	}
	return squareCount;
}

export async function part2(lines: string[]) {
	let squareCount = 0;
	const map = lines.map((line) => line.split(''));
	for (const [rowIndex, row] of map.entries()) {
		for (const [colIndex, col] of row.entries()) {
			if (col === '.') continue;
			const maxSquare = Math.min(map.length - rowIndex, row.length - colIndex);
			for (let squareSize = 1; squareSize < maxSquare; squareSize++) {
				if (row[colIndex + squareSize] !== '#') continue;
				if (map[rowIndex + squareSize]?.[colIndex] !== '#') continue;
				if (map[rowIndex + squareSize]?.[colIndex + squareSize] !== '#') continue;
				squareCount++;
			}
			for (let tiltRows = 1; tiltRows < map.length - rowIndex; tiltRows++) {
				for (let tiltCols = 1; tiltCols < row.length - colIndex; tiltCols++) {
					if (map[rowIndex + tiltRows]?.[colIndex + tiltCols] !== '#') continue;
					if (map[rowIndex + tiltRows + tiltCols]?.[colIndex + tiltCols - tiltRows] !== '#') continue;
					if (map[rowIndex + tiltCols]?.[colIndex - tiltRows] !== '#') continue;
					squareCount++;
				}
			}
		}
	}
	return squareCount;
}
