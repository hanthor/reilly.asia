import { Mail, MessageSquare } from "lucide-react";
import { LinkedinIcon, type IconComponent } from "@/components/brand-icons";
import { LINKEDIN_URL, MATRIX_URL } from "@/lib/social-links";

const CONTACT_EMAIL = "jreilly1821@gmail.com";

interface ContactLink {
  icon: IconComponent;
  href: string;
  title: string;
  subtitle: string;
  color: string;
}

const contactLinks: ContactLink[] = [
  {
    icon: Mail,
    href: `mailto:${CONTACT_EMAIL}`,
    title: "Email",
    subtitle: CONTACT_EMAIL,
    color: "text-earth-teal dark:text-earth-orange",
  },
  {
    icon: MessageSquare,
    href: MATRIX_URL,
    title: "Matrix",
    subtitle: "@james:reilly.asia",
    color: "text-earth-rust dark:text-earth-orange",
  },
  {
    icon: LinkedinIcon,
    href: LINKEDIN_URL,
    title: "LinkedIn",
    subtitle: "Professional Network",
    color: "text-earth-teal dark:text-earth-orange",
  },
];

export default function ContactSection() {
  return (
    <section id="contact" className="py-16 bg-earth-cream dark:bg-earth-brown">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-heading font-bold text-earth-brown dark:text-earth-cream mb-4">Get In Touch</h2>
          <p className="text-xl text-earth-brown dark:text-earth-cream max-w-2xl mx-auto">
            Email is the most reliable way to reach me. I'm also on Matrix and LinkedIn.
          </p>
        </div>

        <div className="max-w-xl mx-auto space-y-4">
          {contactLinks.map((method) => (
            <a
              key={method.title}
              href={method.href}
              {...(method.href.startsWith("http")
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className="flex items-center p-4 bg-earth-cream dark:bg-earth-brown rounded-lg border border-earth-rust dark:border-earth-cream/20 hover:shadow-md hover:border-earth-teal dark:hover:border-earth-orange transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <method.icon className={`w-6 h-6 mr-4 shrink-0 ${method.color}`} aria-hidden="true" />
              <div>
                <div className="font-medium text-earth-brown dark:text-earth-cream">{method.title}</div>
                <div className="text-sm text-earth-brown dark:text-earth-cream">{method.subtitle}</div>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
