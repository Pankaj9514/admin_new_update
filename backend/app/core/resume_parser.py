import re
import pdfplumber
from typing import Optional, Tuple
from io import BytesIO

class ResumeParser:
    """Parse resume PDFs to extract candidate information"""
    
    # Email regex pattern
    EMAIL_PATTERN = re.compile(
        r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}',
        re.IGNORECASE
    )
    
    # Phone patterns for various formats
    PHONE_PATTERNS = [
        re.compile(r'\+?\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,9}'),
        re.compile(r'\(\d{3}\)\s*\d{3}[-.\s]?\d{4}'),
        re.compile(r'\d{3}[-.\s]?\d{3}[-.\s]?\d{4}'),
    ]
    
    # Common address indicators
    ADDRESS_INDICATORS = ['street', 'st.', 'avenue', 'ave.', 'road', 'rd.', 
                          'drive', 'dr.', 'lane', 'ln.', 'boulevard', 'blvd.',
                          'apt', 'suite', 'floor', 'unit', '#']

    JOB_TITLE_KEYWORDS = [
        "manager",
        "engineer",
        "developer",
        "analyst",
        "consultant",
        "executive",
        "specialist",
        "communications",
        "marketing",
        "intern",
        "lead",
        "director",
        "officer",
        "coordinator",
        "associate",
    ]

    # Section headers / noise that should never be interpreted as a candidate name.
    NAME_BLOCKLIST = {
        "education",
        "objective",
        "summary",
        "profile",
        "skills",
        "experience",
        "projects",
        "certifications",
        "achievements",
        "declaration",
        "resume",
        "curriculum",
        "vitae",
        "contact",
        "address",
        "city",
        "state",
        "country",
        "cid",
    }
    
    @staticmethod
    def extract_text_from_pdf(file_content: bytes) -> str:
        """Extract all text from PDF file"""
        text = ""
        try:
            with pdfplumber.open(BytesIO(file_content)) as pdf:
                for page in pdf.pages:
                    page_text = page.extract_text()
                    if page_text:
                        text += page_text + "\n"
        except Exception as e:
            raise ValueError(f"Failed to parse PDF: {str(e)}")
        return text
    
    @staticmethod
    def extract_email(text: str) -> Optional[str]:
        """Extract first email address from text"""
        match = ResumeParser.EMAIL_PATTERN.search(text)
        return match.group(0).lower() if match else None
    
    @staticmethod
    def extract_phone(text: str) -> Optional[str]:
        """Extract phone number from text"""
        for pattern in ResumeParser.PHONE_PATTERNS:
            match = pattern.search(text)
            if match:
                return match.group(0)
        return None
    
    @staticmethod
    def clean_name(name: Optional[str]) -> str:
        """Remove phone/email/noise from a raw name string."""
        if not name:
            return ""

        cleaned = name.strip()

        # Remove emails and common labels that often appear on same line.
        cleaned = ResumeParser.EMAIL_PATTERN.sub(" ", cleaned)
        cleaned = re.sub(r'(?i)\b(phone|mobile|contact|email|e-mail)\b\s*:?\s*', ' ', cleaned)

        # Remove phone-like number blocks.
        cleaned = re.sub(r'\+?\d[\d\-\s()]{6,}\d', ' ', cleaned)

        # Keep name-safe characters only.
        cleaned = re.sub(r"[^A-Za-z\s.'-]", " ", cleaned)
        cleaned = re.sub(r'\s+', ' ', cleaned).strip(" -,:;|")

        # Convert spaced letters like "H I M A N S H U" -> "HIMANSHU".
        if re.fullmatch(r'(?:[A-Za-z]\s+){2,}[A-Za-z]', cleaned):
            cleaned = cleaned.replace(" ", "")

        return cleaned

    @staticmethod
    def _name_matches_email(name: str, email: Optional[str]) -> bool:
        """
        Validate extracted name against email local-part.
        This helps reject false positives like section headers or locations.
        """
        if not email:
            return True

        local_part = email.split("@")[0].lower()
        local_letters = re.sub(r"[^a-z]", "", local_part)
        if not local_letters:
            return True

        tokens = [re.sub(r"[^a-z]", "", w.lower()) for w in name.split()]
        tokens = [t for t in tokens if len(t) >= 2]
        if not tokens:
            return False

        joined = "".join(tokens)
        if joined and (joined in local_letters or local_letters in joined):
            return True

        return any(token in local_letters for token in tokens)

    @staticmethod
    def _guess_name_from_email(email: Optional[str]) -> Optional[str]:
        """Fallback name when resume name extraction is unreliable."""
        if not email:
            return None

        local = email.split("@")[0]
        local = re.sub(r"[._-]+", " ", local)
        local = re.sub(r"\d+", " ", local)
        local = re.sub(r"\s+", " ", local).strip()
        if not local:
            return None

        guessed = " ".join(part.capitalize() for part in local.split())
        return guessed if guessed else None

    @staticmethod
    def is_valid_candidate_name(name: Optional[str]) -> bool:
        """Validate that extracted name looks like a person name, not a job title/noise."""
        cleaned = ResumeParser.clean_name(name)
        if not cleaned:
            return False

        words = [w for w in cleaned.split() if w]
        if len(words) == 1 and len(words[0]) < 4:
            return False
        if len(words) > 5:
            return False
        if any(len(w) > 35 for w in words):
            return False

        lowered_words = [w.lower() for w in words]
        if any(word in ResumeParser.NAME_BLOCKLIST for word in lowered_words):
            return False

        if len(words) == 1 and words[0].isupper() and len(words[0]) <= 5:
            return False

        lowered = f" {cleaned.lower()} "
        if " at " in lowered:
            return False
        if any(f" {kw} " in lowered for kw in ResumeParser.JOB_TITLE_KEYWORDS):
            return False
        if any(token in lowered for token in ["resume", "curriculum vitae", "objective", "profile summary"]):
            return False

        # Must contain letters, and should not be mostly numeric/symbolic.
        if not re.search(r"[A-Za-z]", cleaned):
            return False
        if re.fullmatch(r"[\W\d_]+", cleaned):
            return False

        return True

    @staticmethod
    def extract_name(text: str, email: Optional[str] = None) -> Optional[str]:
        """
        Extract candidate name from resume.
        Uses multiple strategies:
        1. First non-empty line (common resume format)
        2. Text before email on same line
        3. Name pattern matching
        """
        lines = [line.strip() for line in text.split('\n') if line.strip()]
        
        if not lines:
            return None

        # Strategy 1: explicit "Name: John Doe" style line.
        for raw_line in lines[:20]:
            match = re.search(r'(?i)\bname\b\s*[:\-]\s*(.+)$', raw_line)
            if match:
                name = ResumeParser.clean_name(match.group(1))
                if ResumeParser.is_valid_candidate_name(name):
                    return name

        # Strategy 2: line containing email often has name before it.
        if email:
            email_lower = email.lower()
            for raw_line in lines[:20]:
                if email_lower in raw_line.lower():
                    before_email = raw_line.lower().split(email_lower)[0]
                    name = ResumeParser.clean_name(before_email)
                    if ResumeParser.is_valid_candidate_name(name):
                        return name
        
        # First few lines usually contain the candidate's name.
        skip_words = ['resume', 'cv', 'curriculum', 'vitae', 'profile', 'objective']
        for raw_line in lines[:6]:
            line = raw_line.strip()
            if not line:
                continue
            if any(word in line.lower() for word in skip_words):
                continue

            name = ResumeParser.clean_name(line)

            if ResumeParser.is_valid_candidate_name(name):
                if not any(indicator in name.lower() for indicator in ResumeParser.ADDRESS_INDICATORS):
                    return name
        
        return None
    
    @staticmethod
    def extract_address(text: str) -> Optional[str]:
        """Extract address from resume text"""
        lines = text.split('\n')
        
        for line in lines:
            line = line.strip()
            if not line:
                continue
                
            # Check for address indicators
            line_lower = line.lower()
            if any(indicator in line_lower for indicator in ResumeParser.ADDRESS_INDICATORS):
                # Clean up the address
                address = re.sub(r'[|•·]', '', line).strip()
                if len(address) > 10:  # Reasonable address length
                    return address[:255]  # Limit length
        
        # Look for patterns like "City, State ZIP"
        zip_pattern = re.compile(r'[A-Za-z]+,?\s+[A-Z]{2}\s+\d{5}(-\d{4})?')
        for line in lines:
            if zip_pattern.search(line):
                return line.strip()[:255]
        
        return None
    
    @classmethod
    def parse(cls, file_content: bytes) -> dict:
        """
        Parse a PDF resume and extract key information.
        
        Returns:
            dict with keys: email, name, phone, address, raw_text
        """
        text = cls.extract_text_from_pdf(file_content)
        
        if not text.strip():
            raise ValueError("PDF appears to be empty or could not be read")
        
        email = cls.extract_email(text)
        name = cls.extract_name(text, email)
        if name and email and not cls._name_matches_email(name, email):
            name = None
        if not name:
            name = cls._guess_name_from_email(email)
        phone = cls.extract_phone(text)
        address = cls.extract_address(text)
        
        return {
            'email': email,
            'name': name,
            'phone': phone,
            'address': address,
            'raw_text': text[:5000]  # Store first 5000 chars for reference
        }
