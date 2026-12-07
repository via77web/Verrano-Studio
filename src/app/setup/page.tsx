export const metadata = { title: "Setup required" };
export default function Setup() {
  return (
    <main className="max-w-xl mx-auto py-20 px-6 text-[14px] leading-relaxed text-ink-200">
      <div className="text-[13px] font-semibold tracking-[0.3em] text-brass-500">VERRANO</div>
      <h1 className="mt-3 text-xl font-semibold text-ink-100">Connect a database to start</h1>
      <ol className="mt-6 list-decimal pl-5 space-y-2">
        <li>Run <code className="timecode text-brass-400">npx supabase start</code> (Docker must be running).</li>
        <li>Copy <code className="timecode">.env.example</code> to <code className="timecode">.env.local</code> and paste the API URL, publishable key and service role key it prints.</li>
        <li>Restart <code className="timecode">npm run dev</code> and start the worker with <code className="timecode">npm run worker</code>.</li>
      </ol>
      <p className="mt-6 text-ink-400">Full steps are in DEPLOYMENT.md.</p>
    </main>
  );
}
