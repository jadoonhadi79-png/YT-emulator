// Safe, zero-eval Recursive Descent Mathematical Expression Evaluator
// Supports Standard & Scientific modes, DEG/RAD trigonometry, factorial, powers, constants, and clean floating-point rounding.

export type AngleMode = 'DEG' | 'RAD';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^' | '%' | '!' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt');

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error('Invalid decimal number');
        numStr += s[i++];
      }
      // Scientific notation e.g. 1.5e-4 or 2E+3
      if (i < s.length && (s[i] === 'e' || s[i] === 'E') && i + 1 < s.length && (/[0-9+-]/.test(s[i + 1]))) {
        numStr += s[i++];
        if (s[i] === '+' || s[i] === '-') numStr += s[i++];
        if (i >= s.length || !/[0-9]/.test(s[i])) {
          throw new Error('Malformed scientific notation');
        }
        while (i < s.length && /[0-9]/.test(s[i])) {
          numStr += s[i++];
        }
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let name = '';
      while (i < s.length && /[a-zA-Z0-9]/.test(s[i])) {
        name += s[i++];
      }
      tokens.push({ type: 'ident', name: name.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%' || ch === '!') {
      tokens.push({ type: 'op', op: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }

  // Insert implicit multiplication: 2pi, 2(3), )(, )2, pi(2)
  const withImplicit: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    const prev = withImplicit[withImplicit.length - 1];
    if (prev) {
      const prevIsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'op' && prev.op === '!') ||
        (prev.type === 'op' && prev.op === '%') ||
        (prev.type === 'ident' && (prev.name === 'pi' || prev.name === 'e' || prev.name === 'ans'));
      const currStartsValue =
        curr.type === 'number' || curr.type === 'lparen' || curr.type === 'ident';
      if (prevIsValue && currStartsValue) {
        withImplicit.push({ type: 'op', op: '*' });
      }
    }
    withImplicit.push(curr);
  }
  return withImplicit;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error('Factorial requires a non-negative integer');
  }
  if (n > 170) {
    throw new Error('Factorial overflow (> 170!)');
  }
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function cleanFloat(val: number): number {
  if (!Number.isFinite(val)) {
    throw new Error('Result is undefined or infinite');
  }
  if (Math.abs(val) < 1e-13) return 0;
  // Clean floating point artifacts like 0.1 + 0.2 = 0.30000000000000004
  return Number(val.toPrecision(12));
}

export function evaluateExpression(
  expr: string,
  angleMode: AngleMode = 'DEG',
  lastAnswer = 0
): number {
  const trimmed = expr.trim();
  if (!trimmed) throw new Error('Empty expression');

  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const toRad = (v: number) => (angleMode === 'DEG' ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (angleMode === 'DEG' ? (v * 180) / Math.PI : v);

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && ((peek() as any).op === '+' || (peek() as any).op === '-')) {
      const op = (consume() as any).op;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && ((peek() as any).op === '*' || (peek() as any).op === '/')) {
      const op = (consume() as any).op;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && ((peek() as any).op === '+' || (peek() as any).op === '-')) {
      const op = (consume() as any).op;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    if (peek()?.type === 'op' && (peek() as any).op === '^') {
      consume();
      const exp = parseUnary(); // Right-associative: 2^3^2 = 512, 2^-2 = 0.25
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && ((peek() as any).op === '!' || (peek() as any).op === '%')) {
      const op = (consume() as any).op;
      if (op === '!') {
        val = factorial(val);
      } else {
        val = val / 100;
      }
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      const closing = peek();
      if (!closing || closing.type !== 'rparen') {
        throw new Error('Missing closing parenthesis');
      }
      consume();
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.name;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (name === 'ans') return lastAnswer;

      // Function call: must be followed by '(' or unary primary
      let arg: number;
      if (peek()?.type === 'lparen') {
        consume();
        arg = parseExpression();
        const closing = peek();
        if (!closing || closing.type !== 'rparen') {
          throw new Error(`Missing closing parenthesis for ${name}()`);
        }
        consume();
      } else {
        arg = parseUnary();
      }

      switch (name) {
        case 'sin':
          return cleanFloat(Math.sin(toRad(arg)));
        case 'cos':
          return cleanFloat(Math.cos(toRad(arg)));
        case 'tan': {
          const rad = toRad(arg);
          if (Math.abs(Math.cos(rad)) < 1e-14) throw new Error('Tangent undefined at 90°');
          return cleanFloat(Math.tan(rad));
        }
        case 'asin':
          if (arg < -1 || arg > 1) throw new Error('asin domain error [-1, 1]');
          return cleanFloat(fromRad(Math.asin(arg)));
        case 'acos':
          if (arg < -1 || arg > 1) throw new Error('acos domain error [-1, 1]');
          return cleanFloat(fromRad(Math.acos(arg)));
        case 'atan':
          return cleanFloat(fromRad(Math.atan(arg)));
        case 'log':
        case 'log10':
          if (arg <= 0) throw new Error('Logarithm domain error (> 0)');
          return cleanFloat(Math.log10(arg));
        case 'ln':
          if (arg <= 0) throw new Error('Natural log domain error (> 0)');
          return cleanFloat(Math.log(arg));
        case 'sqrt':
          if (arg < 0) throw new Error('Square root of negative number');
          return cleanFloat(Math.sqrt(arg));
        case 'abs':
          return Math.abs(arg);
        case 'exp':
          return Math.exp(arg);
        default:
          throw new Error(`Unknown function "${name}"`);
      }
    }

    throw new Error('Unexpected token in expression');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing input');
  }
  return cleanFloat(result);
}

export function formatCalculatorNumber(n: number): string {
  if (!Number.isFinite(n)) return 'Error';
  if (Math.abs(n) !== 0 && (Math.abs(n) >= 1e12 || Math.abs(n) < 1e-9)) {
    return n.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return String(n);
}
