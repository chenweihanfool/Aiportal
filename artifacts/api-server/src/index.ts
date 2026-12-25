import app from "./app";
import { logger } from "./lib/logger";
import { startDashboardWarmJob } from "./lib/dashboardSummary";
import { startSummaryFetchJob } from "./jobs/summaryFetchJob";
import { startDailySnapshotJob } from "./jobs/dailySnapshotJob";
import { startRepoTreeAiJob } from "./jobs/repoTreeAiJob";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

startSummaryFetchJob();
startDailySnapshotJob();
startDashboardWarmJob();
startRepoTreeAiJob();
