import re
MAP=[('Applied-AI-Engineering','AI-Guide'),('Resume','Resume'),('Behavioral','Behavioral'),('Project_Deep_Dive','Project-Deep-Dive'),
('Common-Step-Java-Coding','Common-Java-Coding'),('Stream-API-Coding-Level-II','Common-Stream-API-L2'),('Stream-API-Coding-Level-I-','Common-Stream-API-L1'),
('HLD-Interview-Book','HLD-Book'),('INTERVIEW_QA_COMPLETE','Tixolve-QA'),('LLD-Interview-Book','LLD-Book'),
('Step-10-','Step-10-Boot-L3-Scenario'),('Step-11-','Step-11-Boot-L4'),('Step-12-','Step-12-Security-L1'),('Step-13-','Step-13-Security-L2'),
('Step-14-','Step-14-MVC-L1'),('Step-15-','Step-15-SQL'),('Step-16-','Step-16-JPA-L1'),('Step-17-','Step-17-Kafka'),('Step-18-','Step-18-Microservices-L1'),
('Step-19-','Step-19-Microservices-L2'),('Step-20-','Step-20-Microservices-Patterns'),('Step-21-','Step-21-Maven-Git-L1'),('Step-22-','Step-22-Maven-Git-Gradle-Deploy'),
('Step-23-','Step-23-JUnit-Mockito'),('Step-1-','Step-1-Core-Java-L1'),('Step-2-','Step-2-Core-Java-L2'),('Step-3-','Step-3-Core-Java-L3'),('Step-4-','Step-4-Core-Java-L4'),
('Step-5-','Step-5-Design-Patterns'),('Step-6-','Step-6-Spring-L1'),('Step-7-','Step-7-Spring-L2'),('Step-8-','Step-8-Boot-L1'),
('Updated_AI_Production','AI-Prod-QBank'),('Salary_Negotiation','Salary-Guide')]
def short(fn):
    for k,v in MAP:
        if k in fn: return v
    raise Exception(fn)
