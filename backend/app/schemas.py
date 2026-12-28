from typing import Annotated, Literal

from pydantic import BaseModel, Field, HttpUrl, StringConstraints, model_validator

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Identifier = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.:-]+$", max_length=120)]
Category = Literal["potassium", "phosphorus", "nutrition"]
Decision = Literal["approved", "needs_review", "corrected"]
Rating = Literal["acceptable", "needs_work"]


class Evidence(BaseModel):
    evidence_id: Identifier
    document_id: Identifier
    title: Text
    page: int | None = Field(default=None, ge=1)
    section: Text | None = None
    original_text: Text
    population: Text | None = None
    conditions: Text | None = None
    source_url: HttpUrl | None = None
    doi: Text | None = None


class Question(BaseModel):
    question_id: Identifier
    category: Category
    question: Text
    reference_evidence_ids: list[Identifier] = Field(default_factory=list)
    answerability: Literal["answerable", "unanswerable"] = "answerable"
    partition: Literal["development", "test"] = "development"

    @model_validator(mode="after")
    def check_references(self):
        if self.answerability == "answerable" and not self.reference_evidence_ids:
            raise ValueError("An answerable question requires reference evidence")
        return self


class Replay(BaseModel):
    question_id: Identifier
    style: Literal["standard", "plain"]
    answer_text: Text
    retrieved_evidence_ids: list[Identifier] = Field(min_length=1)
    citation_mapping: dict[int, Identifier]
    model: Text
    run_id: Text


class AnswerText(BaseModel):
    conclusion: Text
    explanation: list[Text] = Field(default_factory=list)
    population: Text | None = None
    conditions: Text | None = None


class EvidenceCard(Evidence):
    citation_number: int
    cited: bool = False


class ProviderResult(BaseModel):
    disposition: Literal[
        "verified", "offline_replay", "evidence_only", "generated_local", "generated_ragflow",
        "data_missing", "unsupported", "insufficient", "unconfigured",
        "service_error", "out_of_scope",
    ]
    message: str
    answer: AnswerText | None = None
    evidence: list[EvidenceCard] = Field(default_factory=list)
    provenance: dict[str, str] = Field(default_factory=dict)


class Login(BaseModel):
    username: Text = Field(max_length=32)
    password: str = Field(min_length=1, max_length=200)


class Ask(BaseModel):
    parent_id: int | None = Field(default=None, ge=1, le=9223372036854775807)
    question: Text = Field(max_length=300)


class Feedback(BaseModel):
    rating: Literal["helpful", "unhelpful", "unclear", "explain", "other"]
    comment: str = Field(default="", max_length=1000)


class Assessments(BaseModel):
    accuracy: Rating
    evidence: Rating
    applicability: Rating
    readability: Rating


class Review(BaseModel):
    decision: Decision
    assessments: Assessments
    error_types: list[Literal[
        "fact", "citation", "retrieval", "insufficient", "conditions", "readability", "other",
    ]] = Field(default_factory=list, max_length=7)
    reason: Text = Field(max_length=1500)
    revision: AnswerText | None = None

    @model_validator(mode="after")
    def check_revision(self):
        if self.error_types and (self.decision == "approved" or len(set(self.error_types)) != len(self.error_types)):
            raise ValueError("Error categories must be unique and require revision or further review")
        if (self.decision == "corrected") != (self.revision is not None):
            raise ValueError("A correction requires a revised answer")
        if self.decision == "approved" and "needs_work" in self.assessments.model_dump().values():
            raise ValueError("Approval requires acceptable ratings in all four criteria")
        return self
