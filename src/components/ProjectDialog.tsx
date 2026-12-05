import { FiArrowUpRight } from 'react-icons/fi'
import { projects, type Project } from '../data/info'
import { projectDetails } from '../data/projectDetails'
import { previews } from '../data/previews'
import {
  askAbout,
  closeProject,
  projectSource,
  useProjectDialog,
} from '../lib/projectDialog'
import { Figure } from './Figure'
import { Modal } from './Modal'

/* A project, set as a spec sheet. The band on top is the front vortex card
   enlarged (number, title, status), so a card that opens into it keeps its
   colour all the way. Below, on black: a ruled data table, the plate or the
   running figure, what the project does, and its features numbered on
   hairlines. Every value comes from the data files; nothing is invented.

   Stagger lives in styles/dialogs.css (--i per row), so this file is only
   structure. */

/** The same words the cards and the index use. */
const stateOf = (project: Project) =>
  project.status ??
  (project.live ? 'Live' : project.links.length ? 'Code' : 'Private')

/** The status row spells the state out. */
const statusOf = (project: Project) =>
  project.status ??
  (project.live
    ? 'Live'
    : project.links.length
      ? 'Code public'
      : 'Code private')

export function ProjectDialog({
  onContactClick,
}: {
  onContactClick: () => void
}) {
  const { num, carried } = useProjectDialog()
  const project = projects.find((item) => item.num === num) ?? null
  const preview = project ? previews[project.num] : undefined

  return (
    <Modal
      open={project !== null}
      onClose={closeProject}
      carried={carried}
      returnTo={projectSource()}
      titleId="project-title"
      className="project-modal"
      title={project?.title}
      kicker={
        project && (
          <>
            <span className="marks" aria-hidden="true" />
            <span className="sr-only">Project </span>
            <span className="tabular-nums">{project.num}</span>
          </>
        )
      }
      status={
        project && (
          <>
            {project.live && <span className="mark" aria-hidden="true" />}
            {stateOf(project)}
          </>
        )
      }
    >
      {project && (
        <div className="spec">
          <div className="spec-data">
            <dl className="spec-table">
              <div className="spec-row ruled">
                <dt className="label print">Type</dt>
                <dd className="print">{project.type}</dd>
              </div>
              <div className="spec-row ruled">
                <dt className="label print">Year</dt>
                <dd className="print tabular-nums">{project.year}</dd>
              </div>
              <div className="spec-row ruled">
                <dt className="label print">Built with</dt>
                <dd className="print">{project.tags.join(', ')}</dd>
              </div>
              <div className="spec-row ruled">
                <dt className="label print">Status</dt>
                <dd className="print">
                  {project.live && <span className="mark" aria-hidden="true" />}
                  {statusOf(project)}
                </dd>
              </div>
              <div className="spec-row ruled">
                <dt className="label print">Links</dt>
                {project.links.length > 0 ? (
                  <dd className="spec-links print">
                    {project.links.map((link) => (
                      <a
                        key={link.url}
                        className="bracket"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {/* A live product is named by its address. */}
                        {project.live && preview ? preview.domain : link.label}
                        <FiArrowUpRight aria-hidden="true" />
                        <span className="sr-only">(opens in new tab)</span>
                      </a>
                    ))}
                  </dd>
                ) : (
                  <dd className="private-project-note print">
                    The code for this project isn't public. Ask me about it
                    and I'll walk you through it.
                  </dd>
                )}
              </div>
            </dl>
            <section className="spec-about ruled" aria-labelledby="project-about">
              <h3 id="project-about" className="label print">
                What it does
              </h3>
              <p className="print">{project.description}</p>
            </section>
          </div>

          <div className="spec-show">
            {/* One slot, three cases: a screenshot plate, a running figure,
                or (while a figure is not drawn yet) nothing, and the layout
                closes up around it. */}
            <div className="spec-figure">
              {preview ? (
                <figure className="spec-plate">
                  <span className="frame">
                    <span className="wipe">
                      <img
                        src={preview.image}
                        srcSet={preview.srcSet}
                        sizes="(min-width: 761px) 36vw, 100vw"
                        alt={`${project.title} homepage`}
                        width="1280"
                        height="720"
                      />
                    </span>
                  </span>
                  {/* Two parts, like the running figures' captions: what
                      the plate is, then what it shows. */}
                  <figcaption className="label print">
                    <span>Fig. {project.num}, screenshot</span>
                    <span>Homepage, {preview.domain}</span>
                  </figcaption>
                </figure>
              ) : (
                <Figure num={project.num} />
              )}
            </div>
            <ol className="spec-features" aria-label="Features">
              {projectDetails[project.num].features.map((feature, i) => (
                <li className="ruled" key={feature}>
                  <span
                    className="label tabular-nums print"
                    aria-hidden="true"
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="print">{feature}</span>
                </li>
              ))}
            </ol>
          </div>

          <button
            className="button button-solid spec-ask"
            onClick={() => {
              // The contact sheet takes this one's place; folding back into
              // the card first would send the eye the wrong way. It is told
              // which project the question is about.
              askAbout(project.num)
              closeProject({ morph: false })
              onContactClick()
            }}
          >
            Ask about this project
          </button>
        </div>
      )}
    </Modal>
  )
}
