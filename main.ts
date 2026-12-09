const STEP = 900_000;
const UNIT = 1_000_000_000_000n;
const BUY_PCT = 20;
const LOOKBACK = 24;
const MOMENTUM_BARS = 16;
const COOLDOWN = 16 * STEP;
const ELIGIBILITY_DELAY = 48 * 60 * 60_000;
const BPS = 10_000n;
const FEE_BPS = 30n;
const ENTRY_MOMENTUM_BPS = 150n;
const EXIT_MOMENTUM_BPS = 120n;
const HARD_STOP_BPS = 200n;
const TRAILING_STOP_BPS = 250n;
const HOLD = { action: 'hold' };

type Order = { time: number; side: 'buy' | 'sell'; amount: bigint };

interface Asset {
  quantity: bigint;
  mark: bigint;
  entry: bigint;
  peak: bigint;
  soldAt: number;
  closes: bigint[];
  lastCloseTime?: number;
  order?: Order;
}

const assets = ['ETH', 'SOL', 'RAY'];
const positions: Asset[] = assets.map(() => ({
  quantity: 0n,
  mark: 0n,
  entry: 0n,
  peak: 0n,
  soldAt: -Infinity,
  closes: [],
}));

let cash = UNIT;
let start: number | undefined;
let hasFilled = false;

function afterFee(amount: bigint): bigint {
  return amount * (BPS - FEE_BPS) / BPS;
}

function settle(position: Asset, time: number, open: bigint): void {
  const order = position.order;
  position.order = undefined;
  if (!order || time !== order.time + STEP) return;

  if (order.side === 'buy') {
    const quantity = afterFee(order.amount) * UNIT / open;
    if (quantity === 0n) return;
    cash -= order.amount;
    position.quantity = quantity;
    position.entry = open;
    position.peak = open;
    hasFilled = true;
  } else {
    cash += afterFee(order.amount * open / UNIT);
    position.quantity = 0n;
    position.soldAt = time;
  }
}

function queueBuy(position: Asset, time: number): object {
  let equity = cash;
  let reserved = 0n;
  for (const other of positions) {
    equity += other.quantity * other.mark / UNIT;
    const order = other.order;
    if (!order) continue;
    // An unseen open can change both BTC and asset balances. Wait for it before sizing.
    if (order.time < time) return HOLD;
    if (order.side === 'buy') reserved += order.amount;
  }

  const spend = equity * BigInt(BUY_PCT) / 100n;
  if (spend === 0n || spend > cash - reserved) return HOLD;
  position.order = { time, side: 'buy', amount: spend };
  return { action: 'buy', pct: BUY_PCT };
}

function decide(line: string): object {
  let candle: { asset: string; t: number; open: string; close: string } | null;
  try {
    candle = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (!candle) return HOLD;
  const index = assets.indexOf(candle.asset);
  const { t, open, close } = candle;
  if (index < 0 || !Number.isSafeInteger(t) ||
      typeof open !== 'string' || typeof close !== 'string' ||
      !/^[1-9][0-9]{0,19}$/.test(open) || !/^[1-9][0-9]{0,19}$/.test(close)) return HOLD;

  start ??= t;
  const position = positions[index];
  // Earlier assets without a line and orders older than one step cannot fill.
  for (const [i, other] of positions.entries()) {
    if (other.order && (other.order.time + STEP < t ||
        (i < index && other.order.time < t))) other.order = undefined;
  }
  settle(position, t, BigInt(open));

  const price = BigInt(close);
  const history = position.closes;
  // Rebuild the signal window after a gap. The price stops still protect open positions.
  if (position.lastCloseTime !== t - STEP) history.length = 0;
  position.lastCloseTime = t;
  const ready = history.length === LOOKBACK;
  const momentumBase = history[LOOKBACK - MOMENTUM_BARS];
  const breakout = ready && price * BPS >= momentumBase * (BPS + ENTRY_MOMENTUM_BPS) &&
    history.every((oldClose) => price > oldClose);
  const momentumBreak = ready && price * BPS <= momentumBase * (BPS - EXIT_MOMENTUM_BPS) &&
    price * BigInt(LOOKBACK) < history.reduce((sum, oldClose) => sum + oldClose, 0n);

  position.mark = price;
  history.push(price);
  if (history.length > LOOKBACK) history.shift();

  if (position.quantity > 0n) {
    if (price > position.peak) position.peak = price;
    const hardStop = price * BPS <= position.entry * (BPS - HARD_STOP_BPS);
    const trailingStop = price * BPS <= position.peak * (BPS - TRAILING_STOP_BPS);
    if (hardStop || trailingStop || momentumBreak) {
      position.order = { time: t, side: 'sell', amount: position.quantity };
      return { action: 'sell', pct: 100 };
    }
    return HOLD;
  }

  // In a quiet window, take one minimum-size position to meet the trade requirement.
  const fallback = !hasFilled && t >= start + ELIGIBILITY_DELAY &&
    positions.every((other) => other.order?.side !== 'buy');
  if (fallback || (t >= position.soldAt + COOLDOWN && breakout)) {
    return queueBuy(position, t);
  }
  return HOLD;
}

async function run(): Promise<void> {
  process.stdin.setEncoding('utf8');
  let buffered = '';
  for await (const chunk of process.stdin) {
    buffered += chunk;
    let newline = buffered.indexOf('\n');
    while (newline !== -1) {
      const answer = decide(buffered.slice(0, newline));
      buffered = buffered.slice(newline + 1);
      if (!process.stdout.write(JSON.stringify(answer) + '\n')) {
        await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
      }
      newline = buffered.indexOf('\n');
    }
  }
  if (buffered.length > 0) process.stdout.write(JSON.stringify(decide(buffered)) + '\n');
}

void run();
