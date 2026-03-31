from pydantic import BaseModel
from typing import List, Optional, Any, Dict

class LoginRequest(BaseModel):
    email: str
    password: str

class UserBase(BaseModel):
    first_name: str
    last_name: Optional[str] = None
    email: str
    user_type: Optional[str] = "candidate"
    status: Optional[str] = 'active'
    profile_photo_url: Optional[str] = None

class UserOut(UserBase):
    id: int
    created_at: Any
    
    class Config:
        from_attributes = True

class UserCreate(UserBase):
    password: Optional[str] = None

class CategoryCreate(BaseModel):
    name: str
    description: Optional[str] = None
    status: Optional[str] = 'active'

class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None

class UseCaseCreate(BaseModel):
    name: str
    description: Optional[str] = None
    category_id: Optional[int] = None
    status: Optional[str] = 'active'

class UseCaseUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category_id: Optional[int] = None
    status: Optional[str] = None

class CandidateOnboardingUpdate(BaseModel):
    professional_identity: Optional[str] = None
    background_category: Optional[str] = None
    experience_level: Optional[str] = None
    career_objective: Optional[str] = None
    onboarding_completed: Optional[bool] = False

class ProfileUpdate(BaseModel):
    bio: Optional[str] = None
    skills: Optional[List[str]] = None
    professional_summary: Optional[str] = None
    education: Optional[List[Dict[str, Any]]] = None
    experience: Optional[List[Dict[str, Any]]] = None
    social_links: Optional[Dict[str, Any]] = None

class BatchUpdateSchema(BaseModel):
    ids: List[int]
    data: Dict[str, Any]

class BatchDeleteSchema(BaseModel):
    ids: List[int]
