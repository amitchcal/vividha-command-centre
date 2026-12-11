-- 0.7.1: AG-13 competitor brief was cut off at 5000 tokens with 5 sources.
update agent_prompts set max_tokens = 12000
 where agent_id = 'AG-13' and brand_id is null and active;

-- Replace the dead Maven URL (404) with a reachable executive-AI benchmark.
update brand_profiles
   set competitors = jsonb_set(competitors, '{4}',
       '{"name":"Coursera: GenAI for Executives (IBM, Vanderbilt, Microsoft courses)","url":"https://www.coursera.org/explore/genai-for-executives"}'::jsonb),
       updated_at = now()
 where brand_id = 'accelpro';
