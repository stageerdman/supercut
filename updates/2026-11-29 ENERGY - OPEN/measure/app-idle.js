// The installed app sitting idle on its home window: launches it, finds its own processes (the app and the
// WebKit helpers that appeared with it), and averages `top` CPU / POWER / idle wake-ups over one window.
// Usage: node app-idle.js [seconds=30]. The home window plays nothing, so this is silent.
const { execFileSync, spawn } = require('child_process');

const SECONDS = Number(process.argv[2] || 30);
const pids = (re) => execFileSync('ps', ['-axo', 'pid=,comm=']).toString().split('\n')
  .map((l) => l.trim().match(/^(\d+)\s+(.*)$/)).filter((m) => m && re.test(m[2])).map((m) => m[1]);
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

function topFor(ids, seconds) {
  const args = ['-l', '2', '-s', String(seconds), '-stats', 'pid,command,cpu,power,idlew', ...ids.flatMap((p) => ['-pid', p])];
  const out = execFileSync('top', args).toString();
  const last = out.lastIndexOf('PID');
  return out.slice(last).split('\n').slice(1).filter((l) => l.trim()).map((l) => l.trim().split(/\s{2,}|\s+(?=[\d.]+(\s|$))/).filter(Boolean).join(' | '));
}

(async () => {
  const before = new Set(pids(/WebKit/));
  spawn('open', ['-a', 'Magic Cut'], { stdio: 'ignore' });
  await wait(15);
  const app = pids(/MacOS\/supercut$/);
  const helpers = pids(/WebKit/).filter((p) => !before.has(p));
  if (!app.length) throw new Error('app-idle: Magic Cut did not start');
  console.log(`app ${app} helpers ${helpers}: ${SECONDS} s average on the home window`);
  for (const row of topFor([...app, ...helpers], SECONDS)) console.log(row);
  execFileSync('osascript', ['-e', 'quit app "Magic Cut"']);
})();
