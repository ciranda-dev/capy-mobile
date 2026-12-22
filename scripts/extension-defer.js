// the worker's extension is packed when it is installed; without it the require is left to fail at run time
try {
  require.resolve('capy-enterprise')
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err
  process.stdout.write('--defer capy-enterprise')
}
