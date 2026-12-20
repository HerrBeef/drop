import '@/styles/tailwind.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: {
    template: '%s - Headwater',
    default: 'Headwater - An open Steam',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className="text-zinc-100 bg-zinc-950 antialiased">
        {children}
      </body>
    </html>
  )
}
