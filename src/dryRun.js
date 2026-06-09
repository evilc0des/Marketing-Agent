const { runPipeline } = require('./index');

async function execute() {
  console.log('--- STARTING DRY RUN OF REDDIT PIPELINE ---');
  try {
    await runPipeline();
    console.log('--- DRY RUN COMPLETED SUCCESSFULLY ---');
  } catch (error) {
    console.error('--- DRY RUN ENCOUNTERED ERROR ---');
    console.error(error);
    process.exit(1);
  }
}

execute();
