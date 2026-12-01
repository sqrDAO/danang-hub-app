import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Layout from '../../components/Layout'
import { formatHubDate } from '../../utils/timezone'
import { appLocale } from '../../utils/appLocale'
import './LegalPage.css'

// Public /privacy and /terms (#323, #324). The text lives in the locale files
// under legal.<doc>, so the wording can change without touching this file.
// Set this to the day sqrDAO approves the current wording.
const EFFECTIVE_DATE = '2026-12-01T00:00:00+07:00'
const CONTACT_EMAIL = 'danang.hub@sqrdao.com'
const OTHER_DOC = { privacy: { to: '/terms', label: 'legal.seeAlsoTerms' }, terms: { to: '/privacy', label: 'legal.seeAlsoPrivacy' } }

// An item is plain text, or { term, text } for a bold lead-in.
const Item = ({ item }) => (
  typeof item === 'string'
    ? <li>{item}</li>
    : <li><strong>{item.term}</strong> {item.text}</li>
)

const Section = ({ section }) => (
  <section className="legal-section">
    <h2>{section.heading}</h2>
    {section.paragraphs?.map((text) => <p key={text}>{text}</p>)}
    {section.items && (
      <ul>
        {section.items.map((item) => <Item key={item.term || item} item={item} />)}
      </ul>
    )}
  </section>
)

// t() with returnObjects gives back the key string when it is missing.
const asList = (value) => (Array.isArray(value) ? value : [])

const LegalPage = ({ doc }) => {
  const { t, i18n } = useTranslation()
  const date = formatHubDate(EFFECTIVE_DATE, appLocale(i18n.language), { dateStyle: 'long' })
  const other = OTHER_DOC[doc]
  // Footer links arrive here scrolled to the bottom; the router keeps scroll.
  useEffect(() => window.scrollTo(0, 0), [doc])
  return (
    <Layout public>
      <article className="legal-page container">
        <h1 className="page-title">{t(`legal.${doc}.title`)}</h1>
        <p className="legal-effective">{t('legal.effectiveDate', { date })}</p>
        {asList(t(`legal.${doc}.intro`, { returnObjects: true })).map((text) => <p key={text}>{text}</p>)}
        {asList(t(`legal.${doc}.sections`, { returnObjects: true })).map((section) => (
          <Section key={section.heading} section={section} />
        ))}
        <footer className="legal-contact">
          <p>{t('legal.contact')} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
          <p><Link to={other.to}>{t(other.label)}</Link></p>
        </footer>
      </article>
    </Layout>
  )
}

export default LegalPage
