import Navigation from "@/components/navigation";
import HeroSection from "@/components/hero-section";
import AboutSection from "@/components/about-section";
import ExpertiseSection from "@/components/expertise-section";
import ConsultingSection from "@/components/consulting-section";
import ExperienceSection from "@/components/experience-section";
import ProjectsSection from "@/components/projects-section";
import TalksSection from "@/components/talks-section";
import ContactSection from "@/components/contact-section";
import Footer from "@/components/footer";

export default function Home() {
  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:bg-earth-cream focus:text-earth-brown focus:px-4 focus:py-2 focus:rounded focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      <Navigation />
      <main id="main" tabIndex={-1}>
        <HeroSection />
        <AboutSection />
        <ExpertiseSection />
        <ConsultingSection />
        <ExperienceSection />
        <ProjectsSection />
        <TalksSection />
        <ContactSection />
      </main>
      <Footer />
    </div>
  );
}
