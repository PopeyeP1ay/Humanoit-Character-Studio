// Legacy entry point for the Windows launcher.
const {spawnSync} = require('node:child_process')
const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d','/c','Install-and-Start.bat'], {cwd:__dirname,stdio:'inherit'})
process.exitCode = result.status ?? 1
