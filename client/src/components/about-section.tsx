import { Card, CardContent } from "@/components/ui/card";

export default function AboutSection() {
  return (
    <section id="about" className="pt-16 bg-earth-cream dark:bg-earth-brown">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-heading font-bold text-earth-brown dark:text-earth-cream mb-4">About</h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <Card className="bg-earth-cream dark:bg-earth-brown dark:border-earth-rust">
            <CardContent className="p-6">
              <h3 className="text-xl font-heading font-semibold text-earth-brown dark:text-earth-cream mb-3">Professional Background</h3>
              <p className="text-earth-brown dark:text-earth-cream leading-relaxed">
                Freelance systems administrator based in India. I work through James Reilly Consulting LLC
                (registered in Ohio), mostly with U.S. clients, remotely.
              </p>
            </CardContent>
          </Card>

          <Card className="bg-earth-cream dark:bg-earth-brown dark:border-earth-rust">
            <CardContent className="p-6">
              <h3 className="text-xl font-heading font-semibold text-earth-brown dark:text-earth-cream mb-3">Core Philosophy</h3>
              <p className="text-earth-brown dark:text-earth-cream leading-relaxed">
                I prefer systems that are automated, documented, and straightforward for someone else to run.
              </p>
            </CardContent>
          </Card>

          <Card className="bg-earth-cream dark:bg-earth-brown dark:border-earth-rust">
            <CardContent className="p-6">
              <h3 className="text-xl font-heading font-semibold text-earth-brown dark:text-earth-cream mb-3">Community Involvement</h3>
              <p className="text-earth-brown dark:text-earth-cream leading-relaxed">
                Active in open source in India — organising and speaking at FOSS United Lucknow meetups, and
                co-chair of IndiaFOSS in 2025 and 2026. Also co-chair of the AlmaLinux Atomic SIG, and a
                contributor across the bootc and Bluefin ecosystems.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
