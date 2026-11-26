// Stub — implemented in step 2.
export interface ScannedNote {
  path: string;
  title: string;
  status: 'published' | 'draft' | 'private';
  includes: string[];
}
export interface ScanResult {
  notes: ScannedNote[];
  cycles: string[][];
}
export async function scanVault(_vaultPath: string): Promise<ScanResult> {
  throw new Error('scanVault not implemented yet (step 2)');
}
