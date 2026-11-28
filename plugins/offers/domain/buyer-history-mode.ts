/**
 * Whether a quote reads the buyer's history (order count and per-buyer uses) or prices every phone as a new buyer
 * (D3317). A token records which one it was priced with in its `bh` claim (D3403).
 */
export type BuyerHistoryMode = 'read' | 'assume_new_buyer';
