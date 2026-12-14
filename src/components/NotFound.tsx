import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-neutral-950 px-4 text-center text-neutral-100">
      <div>
        <h1 className="text-5xl font-semibold">404</h1>
        <p className="mt-2 text-neutral-400">That page doesn't exist.</p>
        <Link to="/login" className="mt-6 inline-block rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950">Go to login</Link>
      </div>
    </div>
  );
}
