import { useCallback, useState } from 'react'
import { Navigation } from './components/Navigation'
import { Hero } from './components/Hero'
import { Tapes } from './components/Tapes'
import { Projects } from './components/Projects'
import { About } from './components/About'
import { Skills } from './components/Skills'
import { Contact } from './components/Contact'
import { Footer } from './components/Footer'
import { ContactForm } from './components/ContactForm'
import { ProjectDialog } from './components/ProjectDialog'
import { TapeCut } from './components/TapeCut'
import { Proof } from './components/Proof'
import { useReveal } from './lib/motion'

export default function App() {
  const [contactOpen, setContactOpen] = useState(false)
  const openContact = useCallback(() => setContactOpen(true), [])
  const closeContact = useCallback(() => setContactOpen(false), [])
  useReveal()

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Navigation onContactClick={openContact} />
      <main id="main">
        <Hero onContactClick={openContact} />
        <Tapes />
        <Projects />
        <About />
        <Skills />
        <Contact onContactClick={openContact} />
      </main>
      <Footer />
      <ProjectDialog onContactClick={openContact} />
      <ContactForm open={contactOpen} onClose={closeContact} />
      <TapeCut />
      <Proof />
    </>
  )
}
