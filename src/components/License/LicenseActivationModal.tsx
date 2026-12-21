export interface LicenseState {
  active: boolean;
  tier: 'community' | 'bench_pro' | 'shop_floor';
  license_key_masked: string;
  instance_id: string;
  machine_id: string;
  customer_email: string;
  verified_at_unix: number;
  commercial_activation_available: boolean;
}

export function LicenseActivationModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
  // Retain the caller contract without fabricating an activation callback.
  onActivated: (state: LicenseState) => void;
}) {
  if (!open) return null;

  // Commercial activation has not passed issuer/lease qualification. Do not solicit
  // license keys or purchases, or imply that a paid license authorizes device service.
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="commercial-license-title"
        className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
      >
        <h2 id="commercial-license-title" className="text-lg font-bold text-white">Commercial License Unavailable</h2>
        <p className="mt-2 text-sm text-slate-300">
          This build cannot verify issuer-signed commercial licenses. Key activation and provider seat release are unavailable.
          Existing local license data is retained; it does not establish a paid entitlement.
        </p>
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-600">
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
