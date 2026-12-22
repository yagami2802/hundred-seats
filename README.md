# Hundred Seats

Put 100 students in the same options trade and see how each one ends up.

You describe a Nifty or Bank Nifty options trade in plain English or Hinglish. A lecture hall of 100 seats shows who makes money and who doesn't, after Indian charges. Then Claude questions your reasoning.

It is a learning tool, not investment advice.

## What it does

- **Reads a trade in plain words.** Claude turns "2 lot 26000 CE liya at 90" into a form you can check.
- **Fills the hall.** Each seat is one percentile of the possible results at expiry. Repeat the trade up to 50 times and watch the seats change.
- **Lets you guess first,** then keeps track of how far off you usually are.
- **Shows the numbers:** breakeven, charges, most you can lose, most you can make, and a payoff graph.
- **Challenges you.** Claude finds the weakest point in your reason and asks about it. It never says what to buy.

## Who does what

| Part | File | Job |
| --- | --- | --- |
| Maths | `engine.js` | Every number on the page. Claude never calculates anything. |
| Prompts | `prompts.js` | What Claude is asked, shared by the page and the server |
| Page | `index.html`, `style.css`, `app.js` | The hall, form, graph and conversation |
| Server | `api/claude.js` | Calls the Claude API without exposing the key |
| Tests | `tests/engine.test.js` | 13 checks, including a textbook Black-Scholes case and charges worked by hand |

## Run it

```
npm test
npm start
```

Then open http://localhost:8000. There is nothing to install. The hall, form and graph work straight away, but Claude needs the server function below.

## Put it online with Claude working

1. Import this repo in Vercel. Framework preset: Other. No build command.
2. Add an environment variable called `ANTHROPIC_API_KEY`. Never commit the key.
3. Set a low monthly spend limit in the Claude Console, because anyone with the link can use the Claude features. The built-in limit of 8 requests a minute is only a basic guard.
4. Deploy.

## Limits

- Prices follow the Black-Scholes model with one volatility. Real markets jump more, so big losses are likelier than shown.
- Trades are held to expiry. Margin, early exit and income tax are not modelled.
- Repeated trades are treated as independent and the same size.
- Prices are typed in, not live.
- Charges use NSE option rates from 1 April 2026 and lot sizes for December 2026. Check both before relying on them.

Built with Claude.
