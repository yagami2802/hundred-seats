# Idea board

Save an idea, get an instant judgement, and put the important ones before a council of five AI advisors.

- `index.html`: the hosted website. Ideas are kept in the visitor's own browser, and judging opens a Claude chat.
- `board/index.html`: the board. It runs as a Claude artifact, which gives it storage and Claude's replies with no API key. Hosted anywhere else, this version cannot save ideas or ask Claude.
- `widget/`: the iPhone Home Screen widget "Idea Drop", which opens the website.

No saved ideas are stored in this repository.

The council follows the [LLM Council skill](https://github.com/aiwithremy/claude-skills-llm-council) by Ole Lehmann, based on Andrej Karpathy's LLM Council.

The project that was here before, Hundred Seats, is kept on the `hundred-seats-backup` branch.
