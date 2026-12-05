import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Modal } from './Modal'
import { profile, projects } from '../data/info'
import { askAbout, useAskedProject } from '../lib/projectDialog'

const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xrevqraa'

export function ContactForm({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<
    'idle' | 'submitting' | 'success' | 'error'
  >('idle')
  const requestRef = useRef<AbortController | null>(null)

  // Opened from a project sheet's "Ask about this project", the sheet says
  // which one in its band and starts the message with its name. Only an
  // empty message is started, and a start nobody wrote after is taken back
  // on closing, so the next plain opening is plain.
  const askedNum = useAskedProject()
  const asked = projects.find((item) => item.num === askedNum) ?? null
  const opening = asked ? `About ${asked.title}: ` : ''
  useEffect(() => {
    if (!open || !opening) return
    setMessage((written) => (written.trim() ? written : opening))
    return () => {
      setMessage((written) => (written === opening ? '' : written))
      askAbout(null)
    }
  }, [open, opening])

  useEffect(() => {
    if (!open) {
      requestRef.current?.abort()
      setStatus('idle')
    }
    return () => requestRef.current?.abort()
  }, [open])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'submitting') return
    const controller = new AbortController()
    requestRef.current = controller
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 15000)
    setStatus('submitting')
    try {
      const response = await fetch(FORMSPREE_ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          message: message.trim(),
        }),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!response.ok) throw new Error('Message was not accepted')
      setStatus('success')
      setName('')
      setEmail('')
      setMessage('')
    } catch {
      if (!controller.signal.aborted || timedOut) setStatus('error')
    } finally {
      clearTimeout(timeout)
      if (requestRef.current === controller) requestRef.current = null
    }
  }

  return (
    // The title and the close button are the sheet's own furniture (Modal's
    // band); this file supplies the words and the form.
    <Modal
      open={open}
      onClose={onClose}
      titleId="contact-title"
      className="contact-modal"
      title={status === 'success' ? 'Message sent' : 'Get in touch'}
      kicker={
        <>
          <span className="marks" aria-hidden="true" />
          {/* One run of text: the band's row is a flex line, and a number
              in its own box would lose the space before it. */}
          {asked ? `Contact, re ${asked.num}` : 'Contact'}
          {asked && <span className="sr-only"> ({asked.title})</span>}
        </>
      }
    >
      {status === 'success' ? (
        <div className="sheet-form contact-success" role="status">
          <p className="sr-only">Message sent.</p>
          <p>
            Thanks for reaching out. I'll get back to you at the email address
            you shared.
          </p>
          {/* The form, and the button that had focus, are gone: hand focus
              to the one control left instead of dropping it on the page. */}
          <button autoFocus className="button button-solid" onClick={onClose}>
            Back to the portfolio
          </button>
        </div>
      ) : (
        <div className="sheet-form">
          <p className="form-intro print">
            Tell me who you are and what you have in mind.
          </p>
          <form onSubmit={handleSubmit}>
            <fieldset className="print" disabled={status === 'submitting'}>
              <div className="form-row">
                <label htmlFor="contact-name">
                  Your name
                  <input
                    id="contact-name"
                    name="name"
                    autoComplete="name"
                    placeholder="Alex Morgan"
                    maxLength={120}
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <label htmlFor="contact-email">
                  Your email
                  <input
                    id="contact-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="alex@example.com"
                    maxLength={254}
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
              </div>
              <label htmlFor="contact-message">
                What's on your mind?
                <textarea
                  id="contact-message"
                  name="message"
                  rows={5}
                  maxLength={5000}
                  required
                  placeholder="A project, an opportunity, or a quick hello…"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </label>
            </fieldset>
            {status === 'error' && (
              <p className="form-error" role="alert">
                The message didn't go through. Check your connection and try
                again, or{' '}
                <a href={`mailto:${profile.email}`}>email me directly</a>.
              </p>
            )}
            <div className="form-footer">
              <span className="print" role="status">
                {status === 'submitting'
                  ? 'Sending your message…'
                  : "I'll reply to the email you share."}
              </span>
              <button
                type="submit"
                disabled={status === 'submitting'}
                className="button button-solid"
              >
                {status === 'submitting' ? 'Sending…' : 'Send message'}
              </button>
            </div>
          </form>
          <div className="form-email ruled">
            <span className="print">
              Or write to{' '}
              <a href={`mailto:${profile.email}`}>{profile.email}</a>
            </span>
          </div>
        </div>
      )}
    </Modal>
  )
}
