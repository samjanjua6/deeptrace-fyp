from datetime import datetime
from typing import Any

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, model_validator

from app.modules.risk.schemas import RiskAssessmentResponse, format_recommendation


class InvestigationCreate(BaseModel):
    title: str | None = None
    description: str | None = None
    client_reference: str | None = None
    priority: int = Field(default=0, ge=0, le=2)


class InvestigationUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    priority: int | None = Field(default=None, ge=0, le=2)
    assigned_analyst_id: str | None = None


class RiskSummary(BaseModel):
    """Score fields that the case lists show for each investigation."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    overall_score: int
    risk_tier: str
    action_directive: str
    recommended_action: str
    overridden_score: int | None = None
    overridden_tier: str | None = None
    authenticity_score: int
    tamper_score: int
    authenticity_tier: str
    transaction_risk_score: int
    transaction_risk_tier: str
    computed_at: datetime

    @model_validator(mode="before")
    @classmethod
    def from_assessment(cls, data: Any) -> Any:
        if isinstance(data, (dict, cls)):
            return data
        tier = data.overriddenTier or data.riskTier
        return {
            "id": data.id,
            "overall_score": data.overallScore,
            "risk_tier": data.riskTier,
            "action_directive": data.actionDirective,
            "recommended_action": format_recommendation(data.actionDirective, tier),
            "overridden_score": data.overriddenScore,
            "overridden_tier": data.overriddenTier,
            "computed_at": data.computedAt,
            **RiskAssessmentResponse._extract_fusion_data(data.fusionParameters, data.overallScore),
        }


class InvestigationResponse(BaseModel):
    id: str
    case_number: str = Field(validation_alias=AliasChoices("case_number", "caseNumber"))
    title: str | None = None
    status: str
    priority: int
    source: str
    client_reference: str | None = Field(default=None, validation_alias=AliasChoices("client_reference", "clientReference"))
    risk_score: int | None = None
    risk_tier: str | None = None
    risk_assessment: RiskSummary | None = Field(default=None, validation_alias=AliasChoices("risk_assessment", "riskAssessment"))
    created_at: datetime = Field(validation_alias=AliasChoices("created_at", "createdAt"))
    updated_at: datetime = Field(validation_alias=AliasChoices("updated_at", "updatedAt"))


class InvestigationFilter(BaseModel):
    status: str | None = None
    priority: int | None = None
    document_type: str | None = None
    search: str | None = None
