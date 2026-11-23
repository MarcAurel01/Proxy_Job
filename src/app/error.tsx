"use client";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-6 text-center">
      <div className="text-6xl">😕</div>
      <h1 className="mt-5 text-xl font-extrabold text-gray-900">Oups, une erreur est survenue</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-500">
        Un problème technique a empêché l&apos;affichage de cette page. Rechargez l&apos;application pour continuer.
      </p>
      {process.env.NODE_ENV !== "production" && error.message && (
        <p className="mt-3 max-w-sm rounded-xl bg-red-50 px-4 py-2 text-xs text-red-600">{error.message}</p>
      )}
      <div className="mt-6 flex gap-3">
        <button
          onClick={() => reset()}
          className="rounded-2xl bg-client-600 px-6 py-3 text-sm font-bold text-white shadow-md transition active:scale-95"
        >
          Réessayer
        </button>
        <button
          onClick={() => {
            window.location.href = "/";
          }}
          className="rounded-2xl border border-gray-200 bg-white px-6 py-3 text-sm font-bold text-gray-700 transition active:scale-95"
        >
          Revenir à l&apos;accueil
        </button>
      </div>
    </div>
  );
}
