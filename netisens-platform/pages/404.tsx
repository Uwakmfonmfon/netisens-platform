import Link from 'next/link'
import Head from 'next/head'

export default function Custom404() {
  return (
    <>
      <Head><title>404 - Netisens</title></Head>
      <div className="min-h-screen grid-bg flex items-center justify-center p-4">
        <div className="text-center">
          <div className="text-8xl font-display font-bold text-primary-600/30 mb-4">404</div>
          <h1 className="text-2xl font-display font-bold text-white mb-2">Page not found</h1>
          <p className="text-slate-400 mb-6">This page doesn't exist or you don't have access.</p>
          <Link href="/dashboard"
            className="inline-flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 rounded-lg transition-colors font-medium">
            Back to Dashboard
          </Link>
        </div>
      </div>
    </>
  )
}
