# Advent of Code

TypeScript puzzle solutions and a CLI for running the current puzzle, saving completed days, and revisiting archived solutions.

## Setup

Use Node.js 24 and make sure `yarn` is available on your PATH. The repository pins Yarn 4.19.0 and includes its release in `.yarn/releases/`. Corepack can select the pinned version:

```sh
corepack enable
yarn install --immutable
```

Create a `.env` file in the repository root with the year you are working on:

```dotenv
AOC_YEAR=2026
```

Archiving commands use this value unless you pass `--year`. An existing `AOC_YEAR` environment variable takes precedence over `.env`.

The CLI runs directly from `bin/src/aoc.ts`, so you can use it immediately after installation without running `build:bin`. The Yarn commands include Node's `--experimental-transform-types` flag to support enums in archived solutions; Node may print an experimental-feature warning.

## Daily workflow

The current puzzle uses three files:

| File                | Purpose                             |
| ------------------- | ----------------------------------- |
| `src/index.ts`      | Current solution                    |
| `inputs/sample.txt` | Sample input copied from the puzzle |
| `inputs/real.txt`   | Your personal puzzle input          |

If those files already exist, edit them directly. To create them from scratch:

```sh
yarn aoc init
```

`init` copies `bin/templates/` into `src/` and creates empty input files, including any missing directories. It refuses to overwrite the current files. `yarn aoc init --force` resets them, replacing the solution and clearing both inputs.

Fill the input files, implement the solution, and run it:

```sh
# Rebuild and run the sample input.
yarn aoc --sample --build

# Run only part 1 against the sample input.
yarn aoc --sample --build --part 1

# Rebuild and run your real input, timing each part.
yarn aoc --build --time
```

`run` is the default command, so `yarn aoc run --sample --build` is equivalent to the first example.

| Option                   | Short form       | Effect                                                                   |
| ------------------------ | ---------------- | ------------------------------------------------------------------------ |
| `--sample`               | `-s`             | Read `inputs/sample.txt`; otherwise use `inputs/real.txt`                |
| `--build`                | `-b`             | Clean `dist/` and compile the current solution before running            |
| `--part 1` or `--part 2` | `-p 1` or `-p 2` | Run only the selected part                                               |
| `--time`                 | `-t`             | Print elapsed time for each part, excluding the runner's result printing |

Without `--build`, the runner uses the existing `dist/index.js`. Rebuild after editing the current solution to avoid running an older version. Builds run from the repository root, stream compiler diagnostics, and fail when the build exits unsuccessfully. A warning on stderr alone does not stop a successful build.

`yarn test` is a shortcut that rebuilds and runs the current puzzle with real input. It also accepts runner options:

```sh
yarn test --sample --part 2
```

## Solution exports and input handling

The default template uses line input:

```ts
export const useRawInput = false;

export async function part1(lines: string[]) {
	return lines;
}

export async function part2(lines: string[]) {
	return lines;
}
```

Return the answer from each function. Functions may be synchronous or asynchronous; the runner awaits the result and prints it. By default it runs part 1, then part 2, skipping any part that is not exported. Requesting a missing part explicitly produces an error. This also supports older archives that contain only one saved part.

In line mode, the runner:

- Normalizes CRLF and CR line endings to LF.
- Removes one final newline before splitting the input into lines.
- Preserves leading and trailing spaces, internal blank lines, and additional blank lines at the end.
- Gives each part its own array, so changing the array in part 1 does not affect part 2.

For input that needs to remain a single string, enable raw mode:

```ts
export const useRawInput = true;

export function part1(input: string) {
	return input;
}
```

Raw mode passes the input string unchanged, including spaces, line endings, and final newlines. Both modes reject a completely empty input file.

## Save a completed day

To save the current puzzle and prepare an empty workspace for the next one:

```sh
yarn inc 1
```

The argument is the day you **just completed**. This is a shortcut for `yarn aoc increment 1`: it archives day 1 using `AOC_YEAR`, then initializes fresh solution and input files. It does not maintain a day counter.

To archive without initializing the next puzzle, or to specify the year explicitly:

```sh
yarn archive 1 --year 2026
```

Archiving moves these three files:

| Current file        | Archive destination                  |
| ------------------- | ------------------------------------ |
| `src/index.ts`      | `archive/2026/Day1.ts`               |
| `inputs/sample.txt` | `archive/2026/inputs/Day1Sample.txt` |
| `inputs/real.txt`   | `archive/2026/inputs/Day1.txt`       |

It creates the year and input directories as needed and adds `inputs/.gitkeep`. Archived `.txt` inputs are ignored by Git; `.gitkeep` preserves the input directory in the repository. Archiving moves only the three files above, so any extra solution helper files need to be preserved separately.

All source files must exist, and existing archive destinations are protected. Pass `--force` (`-f`) only when you intend to replace an existing archive. If a move fails, the runner attempts to restore the current files and any overwritten archive files. If restoration also fails, the error reports where recovery files were retained.

## Run an archived puzzle

```sh
# Run both available parts using the saved sample input.
yarn aoc run-archive 1 2026 --sample

# Run part 2 using the saved real input and print its execution time.
yarn aoc run-archive 1 2026 --part 2 --time
```

Both the day and year are required arguments here. The command loads `archive/<year>/Day<day>.ts` directly through Node's TypeScript support and reads the corresponding archived input. It does not rebuild or change the current puzzle. `--sample`, `--part`, and `--time` work as they do for the current puzzle; `--build` applies only to current-puzzle runs.

Archived inputs must be available locally. After cloning, supply the relevant input files in `archive/<year>/inputs/` before running an archived solution.

## Development commands

| Command                     | Purpose                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------- |
| `yarn build`                | Compile the current solution into `dist/`                                              |
| `yarn build:output`         | Clean `dist/`, then compile the current solution                                       |
| `yarn build:bin`            | Optionally compile the CLI into `bin/dist/`; normal commands run its TypeScript source |
| `yarn clean`                | Remove `dist/`                                                                         |
| `yarn clean:bin`            | Remove `bin/dist/`                                                                     |
| `yarn lint`                 | Check formatting, lint `src/`, and type-check the current solution                     |
| `yarn format` or `yarn fmt` | Format the repository and apply ESLint fixes to `src/`                                 |
| `yarn test`                 | Rebuild and run the current puzzle                                                     |
| `yarn test:runner`          | Run automated CLI regression checks using temporary fixtures                           |

Builds use the TypeScript 7 native compiler through the `@typescript/native` package alias. The `typescript` dependency supplies the TypeScript 6 compatibility API needed by ESLint tooling. Native execution of archived TypeScript does not type-check those solutions.

The VS Code Code Runner configuration runs the **current puzzle** against sample input with a rebuild, even when another TypeScript file is open.

For CLI help:

```sh
yarn aoc --help
yarn aoc run --help
yarn aoc run-archive --help
```
