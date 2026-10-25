import type { ReactNode } from 'react';

export interface FeatureGateProps {
  requiredCommand: string;
  registeredCommands: readonly string[] | null;
  children: ReactNode;
  fallbackMessage?: string;
}

export function FeatureGate({ requiredCommand, registeredCommands, children, fallbackMessage }: FeatureGateProps) {
  if (registeredCommands?.includes(requiredCommand)) return <>{children}</>;
  return (
    <section role="status" aria-label="Unavailable capability" className="my-3 rounded border-l-4 border-amber-500 bg-slate-800 p-4 text-sm text-slate-200">
      <strong>Capability unavailable in this edition</strong>
      <p className="mt-2 text-slate-300">{fallbackMessage ?? 'This operation is not enabled in the Hardened Diagnostic Edition. Read-only diagnostics remain available.'}</p>
    </section>
  );
}
