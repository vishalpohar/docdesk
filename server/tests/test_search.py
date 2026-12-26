from types import SimpleNamespace

from src.search import ABSTENTION_TEXT, RAGSearch


class FakeStore:
    def __init__(self, docs):
        self.docs = docs

    def search(self, query, top_k=5, score_threshold=0.0, filters=None, **kwargs):
        return self.docs


class FakeLLM:
    def __init__(self, output_text: str):
        self.output_text = output_text
        self.interactions = self

    def create(self, **kwargs):
        return SimpleNamespace(output_text=self.output_text)


def test_filters_uncited_sources_and_parses_grouped_citations():
    docs = [
        {
            "content": "Chunk one",
            "metadata": {"doc_id": "a.pdf", "source_file": "a.pdf", "page": 0},
            "similarity_score": 0.8,
        },
        {
            "content": "Chunk two",
            "metadata": {"doc_id": "a.pdf", "source_file": "a.pdf", "page": 1},
            "similarity_score": 0.5,
        },
        {
            "content": "Chunk three",
            "metadata": {"doc_id": "b.pdf", "source_file": "b.pdf", "page": 0},
            "similarity_score": 0.7,
        },
    ]
    rag = RAGSearch(vectorstore=FakeStore(docs), llm=FakeLLM("Fact [1, 3]."))
    result = rag.search_and_summarize("test query")

    assert [s["id"] for s in result["sources"]] == [1, 3]
    assert result["top_score"] == 0.8


def test_abstention_hides_sources():
    docs = [
        {
            "content": "Chunk one",
            "metadata": {"doc_id": "a.pdf", "source_file": "a.pdf", "page": 0},
            "similarity_score": 0.6,
        },
    ]
    rag = RAGSearch(vectorstore=FakeStore(docs), llm=FakeLLM(ABSTENTION_TEXT))
    result = rag.search_and_summarize("unrelated question")

    assert result["answer"] == ABSTENTION_TEXT
    assert result["sources"] == []
    assert result["top_score"] == 0.0


def test_empty_retrieval_skips_llm():
    class BoomLLM:
        interactions = SimpleNamespace(
            create=lambda **kw: (_ for _ in ()).throw(
                AssertionError("LLM should not be called")
            )
        )

    rag = RAGSearch(vectorstore=FakeStore([]), llm=BoomLLM())
    result = rag.search_and_summarize("anything")

    assert result["answer"] == ABSTENTION_TEXT
    assert result["sources"] == []
