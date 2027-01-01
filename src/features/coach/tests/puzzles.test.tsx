import { beforeEach, expect, test, vi } from "vitest";
import { installPuzzleDatabase } from "@/utils/puzzles";

const commands = vi.hoisted(() => ({
  downloadFile: vi.fn(),
  getPuzzleDbInfo: vi.fn(),
  deletePuzzleDatabase: vi.fn(),
  clearProgress: vi.fn(),
}));
vi.mock("@/bindings", () => ({ commands }));
vi.mock("@/utils/directories", () => ({ getPuzzlesDir: async () => "/puzzles" }));
vi.mock("@tauri-apps/plugin-fs", () => ({ readDir: vi.fn() }));
vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn() }));
vi.mock("@tauri-apps/api/path", () => ({
  resolve: async (...parts: string[]) => parts.join("/"),
}));

const install = () => installPuzzleDatabase("puzzle_db_0", "https://example.org/p", "Lichess");

beforeEach(() => {
  vi.clearAllMocks();
  commands.downloadFile.mockResolvedValue({ status: "ok", data: null });
});

test("returns the path of the installed puzzle database", async () => {
  commands.getPuzzleDbInfo.mockResolvedValue({ status: "ok", data: { puzzleCount: 3 } });
  expect(await install()).toBe("/puzzles/Lichess.duckdb");
  expect(commands.deletePuzzleDatabase).not.toHaveBeenCalled();
  expect(commands.clearProgress).toHaveBeenCalledWith("puzzle_db_0");
});

test("removes a downloaded file that is not a puzzle database", async () => {
  commands.getPuzzleDbInfo.mockResolvedValue({ status: "error", error: "not a database" });
  await expect(install()).rejects.toThrow("not a puzzle database");
  expect(commands.deletePuzzleDatabase).toHaveBeenCalledWith("/puzzles/Lichess.duckdb");
});

test("fails when the download fails, and allows another attempt", async () => {
  commands.downloadFile.mockResolvedValue({ status: "error", error: "offline" });
  await expect(install()).rejects.toThrow("offline");
  expect(commands.getPuzzleDbInfo).not.toHaveBeenCalled();
  expect(commands.clearProgress).toHaveBeenCalledWith("puzzle_db_0");
});
