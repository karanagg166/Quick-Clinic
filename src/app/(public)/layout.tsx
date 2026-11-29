import Footer from "@/components/general/Footer";
import PublicHeader from "@/components/general/PublicHeader";

export default function PublicLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <div className="flex min-h-screen flex-col bg-background">
            <PublicHeader />
            <main id="main" className="flex-grow">
                {children}
            </main>
            <Footer />
        </div>
    );
}
