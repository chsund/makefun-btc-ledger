# BTC Ledger strategy

The bot starts in BTC and looks for ETH, SOL and RAY to strengthen against BTC. Each qualifying entry spends 20% of current equity, with at most one position in each asset. The equal entry sizes limit exposure to any single asset while keeping BTC available during choppy or falling markets.

## Entry and exit

- Buy when the close exceeds each of the preceding 24 consecutive 15-minute closes and is at least 1.5% above the close four hours earlier. Re-entry uses the same signal and requires four hours to have elapsed since the last filled sale of that asset.
- Sell the entire position when the close is at least 2% below the entry open, at least 2.5% below the highest price tracked since entry, or at least 1.2% below the close four hours earlier and below the mean of the preceding 24 closes. The trailing peak starts at the entry open and subsequently uses closes. Exit thresholds trigger orders for the next open, so realized losses can exceed the thresholds.
- If 48 hours have elapsed since the first received candle and no buy has filled, queue a single 20% eligibility order on the first available asset. Retry if that order expires unfilled. The usual exit rules apply.

A missing candle resets the affected asset's momentum history. The entry and trailing price stops remain active on a held position when its feed resumes. Signals use BTC-quoted closes, and the bot ignores high, low and volume.

## Replay accounting

The bot tracks cash, positions, marks, and reserved buy spends with integer arithmetic. An order changes balances only when the asset's candle at exactly the next 15-minute step arrives. Settlement uses the next open, the 0.3% fee and the ledger's prescribed flooring. The bot waits to size a new buy if it has yet to see the open for a prior order that may have filled. It uses the current line's close and the latest available marks for the other assets. The harness handles final liquidation.

## Practice replay

The kit's ledger scored 1,011,077,713,411 pBTC, with 1.024080547212 BTC after liquidation, a worst drawdown of 12,697 ppm and 11 filled orders. Holding scored 1,000,000,000,000 pBTC with zero fills. Both practice runs produced identical decisions on all 864 candle lines. The practice window is a single historical sample.
