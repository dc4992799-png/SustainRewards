import { describe, it, expect, beforeEach } from 'vitest';
import { ClarityValue, principalCV, uintCV, booleanCV, listCV, noneCV, someCV, cvToValue } from '@stacks/transactions';

const ERR_NOT_AUTHORIZED = 100;
const ERR_PAUSED = 101;
const ERR_INVALID_AMOUNT = 102;
const ERR_LIST_FULL = 103;
const ERR_ALREADY_MINTER = 104;
const ERR_ALREADY_BURNER = 105;
const ERR_NOT_MINTER = 106;
const ERR_NOT_BURNER = 107;
const ERR_INVALID_PRINCIPAL = 108;

interface TokenState {
  totalSupply: number;
  admin: string;
  paused: boolean;
  minterList: string[];
  burnerList: string[];
  balances: Map<string, number>;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class SustainTokenMock {
  state: TokenState = {
    totalSupply: 1000000000,
    admin: 'ST1TEST',
    paused: false,
    minterList: [],
    burnerList: [],
    balances: new Map(),
  };
  caller: string = 'ST1TEST';

  reset() {
    this.state = {
      totalSupply: 1000000000,
      admin: 'ST1TEST',
      paused: false,
      minterList: [],
      burnerList: [],
      balances: new Map(),
    };
    this.caller = 'ST1TEST';
  }

  getTotalSupply(): Result<number> {
    return { ok: true, value: this.state.totalSupply };
  }

  getBalance(account: string): Result<number> {
    return { ok: true, value: this.state.balances.get(account) || 0 };
  }

  isPaused(): Result<boolean> {
    return { ok: true, value: this.state.paused };
  }

  isMinter(account: string): Result<boolean> {
    return { ok: true, value: this.state.minterList.includes(account) };
  }

  isBurner(account: string): Result<boolean> {
    return { ok: true, value: this.state.burnerList.includes(account) };
  }

  setAdmin(newAdmin: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newAdmin === 'SP000000000000000000002Q6VF78') return { ok: false, value: ERR_INVALID_PRINCIPAL };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  pauseContract(): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.paused = false;
    return { ok: true, value: true };
  }

  addMinter(minter: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (minter === 'SP000000000000000000002Q6VF78') return { ok: false, value: ERR_INVALID_PRINCIPAL };
    if (this.state.minterList.length >= 10) return { ok: false, value: ERR_LIST_FULL };
    if (this.state.minterList.includes(minter)) return { ok: false, value: ERR_ALREADY_MINTER };
    this.state.minterList.push(minter);
    return { ok: true, value: true };
  }

  removeMinter(minter: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!this.state.minterList.includes(minter)) return { ok: false, value: ERR_NOT_MINTER };
    this.state.minterList = this.state.minterList.filter(m => m !== minter);
    return { ok: true, value: true };
  }

  addBurner(burner: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (burner === 'SP000000000000000000002Q6VF78') return { ok: false, value: ERR_INVALID_PRINCIPAL };
    if (this.state.burnerList.length >= 10) return { ok: false, value: ERR_LIST_FULL };
    if (this.state.burnerList.includes(burner)) return { ok: false, value: ERR_ALREADY_BURNER };
    this.state.burnerList.push(burner);
    return { ok: true, value: true };
  }

  removeBurner(burner: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!this.state.burnerList.includes(burner)) return { ok: false, value: ERR_NOT_BURNER };
    this.state.burnerList = this.state.burnerList.filter(b => b !== burner);
    return { ok: true, value: true };
  }

  transfer(amount: number, recipient: string): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === 'SP000000000000000000002Q6VF78') return { ok: false, value: ERR_INVALID_PRINCIPAL };
    const senderBalance = this.state.balances.get(this.caller) || 0;
    if (senderBalance < amount) return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.balances.set(this.caller, senderBalance - amount);
    this.state.balances.set(recipient, (this.state.balances.get(recipient) || 0) + amount);
    return { ok: true, value: true };
  }

  mint(amount: number, recipient: string): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (!this.state.minterList.includes(this.caller)) return { ok: false, value: ERR_NOT_MINTER };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === 'SP000000000000000000002Q6VF78') return { ok: false, value: ERR_INVALID_PRINCIPAL };
    this.state.totalSupply += amount;
    this.state.balances.set(recipient, (this.state.balances.get(recipient) || 0) + amount);
    return { ok: true, value: true };
  }

  burn(amount: number): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (!this.state.burnerList.includes(this.caller)) return { ok: false, value: ERR_NOT_BURNER };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    const senderBalance = this.state.balances.get(this.caller) || 0;
    if (senderBalance < amount) return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.totalSupply -= amount;
    this.state.balances.set(this.caller, senderBalance - amount);
    return { ok: true, value: true };
  }
}

describe('SustainToken', () => {
  let contract: SustainTokenMock;

  beforeEach(() => {
    contract = new SustainTokenMock();
    contract.reset();
  });

  it('sets admin successfully', () => {
    const result = contract.setAdmin('ST2TEST');
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.admin).toBe('ST2TEST');
  });

  it('rejects set admin by non-admin', () => {
    contract.caller = 'ST2FAKE';
    const result = contract.setAdmin('ST3TEST');
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it('pauses and unpauses contract', () => {
    let result = contract.pauseContract();
    expect(result.ok).toBe(true);
    expect(contract.state.paused).toBe(true);
    result = contract.unpauseContract();
    expect(result.ok).toBe(true);
    expect(contract.state.paused).toBe(false);
  });

  it('rejects pause by non-admin', () => {
    contract.caller = 'ST2FAKE';
    const result = contract.pauseContract();
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it('adds and removes minter', () => {
    let result = contract.addMinter('ST2TEST');
    expect(result.ok).toBe(true);
    expect(contract.state.minterList).toContain('ST2TEST');
    result = contract.removeMinter('ST2TEST');
    expect(result.ok).toBe(true);
    expect(contract.state.minterList).not.toContain('ST2TEST');
  });

  it('rejects add minter when list full', () => {
    contract.state.minterList = Array(10).fill('ST2TEST');
    const result = contract.addMinter('ST3TEST');
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_LIST_FULL);
  });

  it('adds and removes burner', () => {
    let result = contract.addBurner('ST2TEST');
    expect(result.ok).toBe(true);
    expect(contract.state.burnerList).toContain('ST2TEST');
    result = contract.removeBurner('ST2TEST');
    expect(result.ok).toBe(true);
    expect(contract.state.burnerList).not.toContain('ST2TEST');
  });

  it('transfers tokens successfully', () => {
    contract.state.balances.set('ST1TEST', 1000);
    const result = contract.transfer(500, 'ST2TEST');
    expect(result.ok).toBe(true);
    expect(contract.state.balances.get('ST1TEST')).toBe(500);
    expect(contract.state.balances.get('ST2TEST')).toBe(500);
  });

  it('rejects transfer when paused', () => {
    contract.state.paused = true;
    const result = contract.transfer(500, 'ST2TEST');
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PAUSED);
  });

  it('mints tokens successfully', () => {
    contract.state.minterList = ['ST1TEST'];
    const result = contract.mint(1000, 'ST2TEST');
    expect(result.ok).toBe(true);
    expect(contract.state.totalSupply).toBe(1000001000);
    expect(contract.state.balances.get('ST2TEST')).toBe(1000);
  });

  it('rejects mint by non-minter', () => {
    const result = contract.mint(1000, 'ST2TEST');
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_MINTER);
  });

  it('burns tokens successfully', () => {
    contract.state.burnerList = ['ST1TEST'];
    contract.state.balances.set('ST1TEST', 1000);
    const result = contract.burn(500);
    expect(result.ok).toBe(true);
    expect(contract.state.totalSupply).toBe(999999500);
    expect(contract.state.balances.get('ST1TEST')).toBe(500);
  });

  it('rejects burn by non-burner', () => {
    const result = contract.burn(500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_BURNER);
  });
});