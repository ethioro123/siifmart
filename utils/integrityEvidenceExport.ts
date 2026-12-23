import type { IntegrityEvidencePacket } from '../services/integrity-engine.service';

export function downloadIntegrityEvidencePacket(value: IntegrityEvidencePacket): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = `integrity-evidence-${value.packetId}.json`; anchor.click(); URL.revokeObjectURL(url);
}
