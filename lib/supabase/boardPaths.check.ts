import { isPublicBoardRoute, isPublicForumsRoute, safeBoardNext } from "./boardPaths";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

assert(isPublicForumsRoute("/board/forums") === true, "hallway is a public Forums route");
assert(isPublicForumsRoute("/board/forums/music") === true, "Room interiors are public to read");
assert(isPublicBoardRoute("/board/forums") === true, "incognito can open the hallway");
assert(isPublicBoardRoute("/board/forums/those-ryderz") === true, "incognito can open official rooms");
assert(isPublicBoardRoute("/board/feed") === false, "feed stays login-gated");
assert(isPublicBoardRoute("/board/login") === true, "login remains a public Board route");

assert(safeBoardNext("/anderzone") === "/anderzone", "signing in from ANDERZONE returns there");
assert(safeBoardNext("%2Fanderzone") === "/anderzone", "an encoded ANDERZONE return path is accepted");
assert(safeBoardNext("/anderzone/../admin") === "/board/feed", "only the exact ANDERZONE path is accepted");
assert(safeBoardNext("/anderzone.evil.com") === "/board/feed", "lookalike paths are refused");
assert(safeBoardNext("//evil.com/anderzone") === "/board/feed", "protocol-relative URLs are refused");
assert(safeBoardNext("https://evil.com/anderzone") === "/board/feed", "absolute URLs are refused");
assert(safeBoardNext("/board/feed?x=1") === "/board/feed?x=1", "Board return paths still work");

console.log("forums public board path checks passed");
