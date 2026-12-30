// Windows looks for a program in the working directory before PATH, so a cloned repository could
// supply its own git.exe. This variable turns that off for Pi, its extensions and what they start.
// It must be set in Pi's own process: passing it only in a child's environment has no effect.
export default function () {
  process.env.NoDefaultCurrentDirectoryInExePath = "1";
}
