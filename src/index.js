require('dotenv').config();
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

const config = require('../config.json');
const { fetchNewPosts, fetchSubredditRulesText, fetchUserComments, useMockMode } = require('./reddit');
const { evaluateSubredditRules, generateReplyVariants } = require('./llm');
const { checkAgainstHistory } = require('./similarity');
const { loadProcessedPostIds, appendStagedReplies } = require('./excel');

const EXCEL_PATH = process.env.EXCEL_FILE_PATH || './staged_replies.xlsx';
const SIMILARITY_THRESHOLD = parseFloat(process.env.SIMILARITY_THRESHOLD || '0.7');
const CRON_SCHEDULE = process.env.CRON_SCHEDULE || '*/15 * * * *';

/**
 * Main execution pipeline
 */
async function runPipeline() {
  console.log(`\n=================== PIPELINE START: ${new Date().toISOString()} ===================`);
  
  if (useMockMode) {
    console.log('[Info] Using Mock Mode: No live API connections will be made to Reddit.');
    console.log('[Info] To run with live APIs, configure your credentials in a .env file.');
  }

  try {
    // 1. Load already processed posts to prevent duplicate entries
    console.log(`Loading processed posts from: ${EXCEL_PATH}`);
    const processedIds = await loadProcessedPostIds(EXCEL_PATH);
    console.log(`Already processed posts: ${processedIds.size}`);

    // 2. Fetch new posts from target subreddits
    console.log(`Target subreddits: ${config.targetSubreddits.join(', ')}`);
    const newPosts = await fetchNewPosts(config.targetSubreddits, 25);
    console.log(`Fetched ${newPosts.length} total posts.`);

    // 3. Filter by buyer-intent phrases and deduplicate
    const intentMatches = [];
    for (const post of newPosts) {
      if (processedIds.has(post.id)) {
        continue; // Skip already processed
      }

      const searchBody = `${post.title} ${post.selftext}`.toLowerCase();
      const matchedPhrase = config.buyerIntentPhrases.find(phrase => 
        searchBody.includes(phrase.toLowerCase())
      );

      if (matchedPhrase) {
        intentMatches.push({ post, matchedPhrase });
      }
    }

    console.log(`Found ${intentMatches.length} new posts matching buyer-intent phrases.`);

    if (intentMatches.length === 0) {
      console.log('No new matches found in this run. Pipeline finished.');
      console.log('=================== PIPELINE END ===================\n');
      return;
    }

    // 4. Fetch user comment history for similarity checks
    console.log('Fetching recent comment history for similarity checks...');
    const userComments = await fetchUserComments(process.env.REDDIT_USERNAME || 'me');
    console.log(`Retrieved ${userComments.length} sent comments for history comparison.`);

    const stagedRecords = [];

    // 5. Evaluate each matched post
    for (const { post, matchedPhrase } of intentMatches) {
      console.log(`\nProcessing post: "${post.title}" (ID: ${post.id}) in r/${post.subreddit}`);
      
      try {
        // A. Fetch rules
        console.log(`Fetching rules for r/${post.subreddit}...`);
        const rulesText = await fetchSubredditRulesText(post.subreddit);

        // B. Run LLM self-promo evaluation
        console.log(`Evaluating subreddit rules via LLM...`);
        const ruleEval = await evaluateSubredditRules(post.subreddit, rulesText);
        console.log(`Self-promo allowed assessment: ${ruleEval.selfPromoAllowed}. Reason: ${ruleEval.reason}`);

        // If subreddit blocks self-promo, reject it (do not stage)
        if (ruleEval.selfPromoAllowed === 'NO') {
          console.log(`[REJECTED] Subreddit r/${post.subreddit} blocks self-promo. Skipping post.`);
          // Still add ID to Excel or tracking to avoid processing it again next run
          stagedRecords.push({
            timestamp: new Date().toISOString(),
            subreddit: post.subreddit,
            postId: post.id,
            postUrl: post.url,
            title: post.title,
            author: post.author,
            matchedPhrase,
            selfPromo: 'NO',
            ruleReason: ruleEval.reason,
            v1: '[N/A - Self Promo Blocked]',
            v2: '[N/A - Self Promo Blocked]',
            v3: '[N/A - Self Promo Blocked]',
            similarity: 0,
            status: 'REJECTED'
          });
          continue;
        }

        // C. Generate 3 replies
        console.log(`Generating 3 reply variants via LLM...`);
        const variants = await generateReplyVariants(post.title, post.selftext, matchedPhrase, config);
        console.log(`Generated ${variants.length} reply variants.`);

        // D. Similarity checks
        let maxSimilarity = 0.0;
        for (const variant of variants) {
          const check = checkAgainstHistory(variant, userComments);
          if (check.score > maxSimilarity) {
            maxSimilarity = check.score;
          }
        }
        console.log(`Highest similarity check score against sent comments: ${maxSimilarity.toFixed(3)}`);

        // E. Store record
        stagedRecords.push({
          timestamp: new Date().toISOString(),
          subreddit: post.subreddit,
          postId: post.id,
          postUrl: post.url,
          title: post.title,
          author: post.author,
          matchedPhrase,
          selfPromo: 'YES',
          ruleReason: ruleEval.reason,
          v1: variants[0] || '',
          v2: variants[1] || '',
          v3: variants[2] || '',
          similarity: maxSimilarity,
          status: 'PENDING'
        });

      } catch (err) {
        console.error(`Failed to process post ${post.id}: ${err.message}`);
      }
    }

    // 6. Write staged records to Excel
    if (stagedRecords.length > 0) {
      console.log(`Writing ${stagedRecords.length} records to ${EXCEL_PATH}...`);
      await appendStagedReplies(EXCEL_PATH, stagedRecords);
      console.log('Excel file updated successfully.');
    } else {
      console.log('No records staged in this run.');
    }

  } catch (err) {
    console.error('Pipeline error:', err.stack);
  }

  console.log('=================== PIPELINE END ===================\n');
}

// Start the daemon
function start() {
  console.log('----------------------------------------------------');
  console.log('EchoPips Reddit Marketing Automation Daemon started.');
  console.log(`Cron schedule: "${CRON_SCHEDULE}"`);
  console.log(`Excel file: ${path.resolve(EXCEL_PATH)}`);
  console.log(`Similarity threshold: ${SIMILARITY_THRESHOLD}`);
  console.log('----------------------------------------------------');

  // Run immediately on startup
  runPipeline().catch(err => console.error('Initial pipeline run failed:', err));

  // Schedule cron job
  cron.schedule(CRON_SCHEDULE, () => {
    runPipeline().catch(err => console.error('Scheduled pipeline run failed:', err));
  });
}

// Start the script if executed directly
if (require.main === module) {
  start();
}

module.exports = {
  runPipeline,
  start
};
