## Introduction
Agents are leaving the demo stage, and the tooling is catching up. This week: an open framework, cheaper evals and lower inference prices.

## Big Story
Example Lab released an open-source framework for tool-using agents. It ships with tracing and evaluation hooks, which is what teams usually bolt on late.

That matters because most agent failures show up after launch. Built-in tracing makes them easier to find.

[Read the full story →](https://example.org/news/agent-framework)

## Quick Updates
### A small model punches up
A 7B-parameter model beat a larger baseline on a public coding benchmark.

[Source →](https://example.org/news/small-model)

### Cheaper hosted inference
A major cloud provider cut per-token prices for hosted open models & made budgeting easier.

[Source →](https://example.org/news/price-cut)

## Research Papers
### Cheaper Evaluation of Language Model Agents
A sampling method cuts evaluation cost while keeping rankings stable. Frequent evals become affordable.

[Read the paper →](https://example.org/arxiv/2601.00001)

### Prompt Caching Strategies for Long Contexts
The authors compare caching layouts for long prompts and report latency gains.

[Read the paper →](https://example.org/arxiv/2601.00002)

## GitHub Repos
### example-org/agent-tracer
Lightweight tracing for agent runs. 4,210 stars.

[View on GitHub →](https://example.org/github/agent-tracer)

### example-org/eval-kit
A small toolkit for scoring outputs against rubrics. 1,870 stars.

[View on GitHub →](https://example.org/github/eval-kit)

## Learning Corner
**Score an agent run in three steps**

1. Write a one-line rubric: what does a good answer look like?
2. Run the agent on 10 real tasks and save each trace.
3. Score each trace pass or fail against the rubric, then fix the most common failure first.

Start small: ten honest examples beat a hundred vague ones.

## Top AI Products
### TraceBoard
A dashboard that visualises agent runs and their costs. Handy alongside the tracing repo above.

[See the product →](https://example.org/producthunt/traceboard)

## Top Tweets
Posts from the AI voices we follow are not available this week, so we are skipping this section.

## Closing Notes
That is the issue. Next week: how teams keep agent costs predictable. Reply and tell us what you want covered.
