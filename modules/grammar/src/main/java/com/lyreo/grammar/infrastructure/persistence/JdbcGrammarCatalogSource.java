package com.lyreo.grammar.infrastructure.persistence;

import com.lyreo.grammar.application.port.GrammarCatalogSource;
import com.lyreo.grammar.domain.GrammarCatalog;
import java.nio.charset.StandardCharsets;
import java.sql.Types;
import java.util.*;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcGrammarCatalogSource implements GrammarCatalogSource {
    private final NamedParameterJdbcTemplate jdbc;
    public JdbcGrammarCatalogSource(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }
    private static String table(String kind) {return switch(kind){case "topic"->"grammar_topic";case "subtopic"->"grammar_subtopic";case "bank"->"grammar_bank";default->throw new IllegalArgumentException("Invalid Grammar catalog kind");};}
    public Optional<GrammarCatalog> find(String kind,UUID id) {
        String table=table(kind), title=kind.equals("bank")?"v.name":"v.title_vi", english=kind.equals("bank")?"v.name":"v.title_en";
        String description=kind.equals("bank")?"NULL":"v.description_vi",descriptionEn=kind.equals("bank")?"NULL":"v.description_en",parent=kind.equals("subtopic")?"v.topic_catalog_id":"NULL::uuid";
        return jdbc.query("SELECT "+title+" AS title,"+english+" AS english,"+description+" AS description,"+descriptionEn+" AS description_en,"+parent+" AS parent_id,v.order_index,c.access_mode,c.required_feature_key,v.id AS version_id FROM "+table+"_version v JOIN "+table+"_catalog c ON c.id=v.catalog_id JOIN dataset_active_release a ON a.release_id=v.release_id WHERE a.domain='grammar-toeic' AND c.id=:id",Map.of("id",id),(rs,n)-> {
            String field=switch(kind){case "topic"->"topic_version_id";case "subtopic"->"subtopic_version_id";default->"bank_version_id";};
            var questions=jdbc.query("SELECT DISTINCT item_id, min(order_index) AS ordering FROM grammar_membership WHERE "+field+"=:version GROUP BY item_id ORDER BY ordering,item_id",Map.of("version",rs.getObject("version_id",UUID.class)),(r,i)->new GrammarCatalog.QuestionRef(r.getObject(1,UUID.class),null));
            return new GrammarCatalog(rs.getString("title"),rs.getString("english"),rs.getString("description"),rs.getString("description_en"),rs.getObject("parent_id",UUID.class),rs.getInt("order_index"),rs.getString("access_mode"),rs.getString("required_feature_key"),questions);
        }).stream().findFirst();
    }
    public Optional<Metadata> metadata(String kind,UUID id) {
        String table=table(kind),title=kind.equals("bank")?"v.name":"v.title_vi",english=kind.equals("bank")?"v.name":"v.title_en";
        String description=kind.equals("bank")?"NULL":"v.description_vi",descriptionEn=kind.equals("bank")?"NULL":"v.description_en",parent=kind.equals("subtopic")?"v.topic_catalog_id":"NULL::uuid";
        String icon=kind.equals("topic")?"v.icon":"NULL::text";
        String difficulty=kind.equals("subtopic")?"v.difficulty_level":"NULL::integer";
        String year=kind.equals("bank")?"v.year":"NULL::integer";
        String field=switch(kind){case "topic"->"topic_version_id";case "subtopic"->"subtopic_version_id";default->"bank_version_id";};
        return jdbc.query(("SELECT %s AS title,%s AS english,%s AS description,%s AS description_en,%s AS parent_id,v.order_index,c.access_mode,c.required_feature_key,%s AS icon,%s AS difficulty_level,%s AS catalog_year,(SELECT count(DISTINCT item_id) FROM grammar_membership m WHERE m.%s=v.id) AS question_count FROM %s_version v JOIN %s_catalog c ON c.id=v.catalog_id JOIN dataset_active_release a ON a.release_id=v.release_id WHERE a.domain='grammar-toeic' AND c.id=:id").formatted(title,english,description,descriptionEn,parent,icon,difficulty,year,field,table,table),Map.of("id",id),(rs,n)->new Metadata(new GrammarCatalog(rs.getString("title"),rs.getString("english"),rs.getString("description"),rs.getString("description_en"),rs.getObject("parent_id",UUID.class),rs.getInt("order_index"),rs.getString("access_mode"),rs.getString("required_feature_key"),List.of()),rs.getInt("question_count"),rs.getString("icon"),rs.getObject("order_index",Integer.class),rs.getObject("difficulty_level",Integer.class),rs.getObject("catalog_year",Integer.class))).stream().findFirst();
    }
    public String status(String kind,UUID id) {return jdbc.queryForObject("SELECT publication_status FROM "+table(kind)+"_catalog WHERE id=:id",Map.of("id",id),String.class);}
    @Override
    public Map<UUID, UUID> itemSubtopicIdsForTopic(UUID topicId) {
        if (topicId == null) {
            return Map.of();
        }
        String sql = """
            WITH published_subtopics AS (
                SELECT d.id AS subtopic_id,
                       (elem.q->>'itemId')::uuid AS item_id,
                       COALESCE(CAST(p.content->>'orderIndex' AS integer), 0) AS subtopic_order,
                       elem.ord::int AS item_order
                FROM content_document d
                JOIN content_publication p ON p.id = d.publication_id
                CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.content->'questions', '[]'::jsonb))
                    WITH ORDINALITY AS elem(q, ord)
                WHERE d.namespace = 'grammar-subtopic'
                  AND d.status = 'PUBLISHED'
                  AND CAST(p.content->>'parentId' AS uuid) = :topicId
                  AND NOT EXISTS (
                      SELECT 1
                      FROM content_source_binding off
                      WHERE off.namespace = d.namespace
                        AND off.document_id = d.id
                        AND NOT off.enabled
                  )
                UNION ALL
                SELECT c.id AS subtopic_id,
                       gm.item_id AS item_id,
                       v.order_index AS subtopic_order,
                       gm.order_index AS item_order
                FROM grammar_subtopic_version v
                JOIN grammar_subtopic_catalog c ON c.id = v.catalog_id
                JOIN dataset_active_release a ON a.release_id = v.release_id
                JOIN grammar_membership gm ON gm.subtopic_version_id = v.id
                LEFT JOIN content_document d ON d.namespace = 'grammar-subtopic' AND d.id = c.id
                    AND NOT EXISTS (
                        SELECT 1
                        FROM content_source_binding b
                        WHERE b.namespace = d.namespace
                          AND b.document_id = d.id
                          AND NOT b.enabled
                    )
                WHERE a.domain = 'grammar-toeic'
                  AND v.topic_catalog_id = :topicId
                  AND c.publication_status = 'PUBLISHED'
                  AND (d.id IS NULL OR (d.status = 'DRAFT' AND d.publication_id IS NULL))
            )
            SELECT item_id, subtopic_id
            FROM published_subtopics
            WHERE item_id IS NOT NULL
            ORDER BY subtopic_order, item_order, item_id, subtopic_id
            """;
        Map<UUID, UUID> result = new LinkedHashMap<>();
        jdbc.query(sql, Map.of("topicId", topicId), rs -> {
            UUID itemId = rs.getObject("item_id", UUID.class);
            UUID subtopicId = rs.getObject("subtopic_id", UUID.class);
            if (itemId != null && subtopicId != null) {
                result.putIfAbsent(itemId, subtopicId);
            }
        });
        return result;
    }

    @Override
    public void updateAccess(String kind, UUID id, String accessMode, String requiredFeatureKey) {
        jdbc.update(
            "UPDATE " + table(kind) + "_catalog SET access_mode = :accessMode, required_feature_key = :featureKey, updated_at = now() WHERE id = :id",
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("accessMode", accessMode)
                .addValue("featureKey", requiredFeatureKey)
        );
    }
    public List<Summary> list(String kind,String query,UUID parentId,String status,int page,int size) {return list(kind,query,parentId,status,"",page,size);}
    public List<Summary> list(String kind,String query,UUID parentId,String status,String access,int page,int size) {
        return jdbc.query(catalogQuery(kind,false),parameters(kind,query,parentId,status,access,page,size),
            (rs,n)->new Summary(rs.getObject("id",UUID.class),rs.getString("title"),rs.getString("title_en"),kind,rs.getObject("parent_id",UUID.class),rs.getString("status"),rs.getString("access_mode"),rs.getInt("question_count")));
    }
    public long count(String kind,String query,UUID parentId,String status,String access) {
        return jdbc.queryForObject(catalogQuery(kind,true),parameters(kind,query,parentId,status,access,0,1),Long.class);
    }

    @Override
    public List<PublishedSummary> listPublished(String kind, UUID parentId, int page, int size) {
        return jdbc.query(
            publishedQuery(kind, false),
            publishedParameters(kind, parentId, page, size),
            (rs, n) -> new PublishedSummary(
                rs.getObject("id", UUID.class),
                kind,
                rs.getString("title"),
                rs.getString("title_en"),
                rs.getString("description"),
                rs.getString("description_en"),
                rs.getObject("parent_id", UUID.class),
                rs.getInt("question_count"),
                rs.getString("access_mode"),
                rs.getString("required_feature_key"),
                rs.getString("parent_access_mode"),
                rs.getString("parent_required_feature_key"),
                rs.getString("icon"),
                rs.getObject("ordering", Integer.class),
                rs.getObject("difficulty_level", Integer.class),
                rs.getObject("catalog_year", Integer.class)
            )
        );
    }

    @Override
    public long countPublished(String kind, UUID parentId) {
        Long count = jdbc.queryForObject(
            publishedQuery(kind, true),
            publishedParameters(kind, parentId, 0, 1),
            Long.class
        );
        return count == null ? 0L : count;
    }

    @Override
    public List<DifficultyLevel> listDifficultyLevels() {
        return jdbc.query("""
            SELECT d.level,
                   d.name_vi,
                   d.description_vi,
                   count(DISTINCT m.item_id) AS question_count
            FROM grammar_difficulty_level_version d
            JOIN dataset_active_release a ON a.release_id = d.release_id AND a.domain = 'grammar-toeic'
            LEFT JOIN grammar_membership m
              ON m.release_id = d.release_id
             AND m.mode = 'difficulty'
             AND m.difficulty_level = d.level
            GROUP BY d.level, d.name_vi, d.description_vi
            ORDER BY d.level
            """, Map.of(), (rs, n) -> mapDifficultyLevel(
                rs.getInt("level"),
                rs.getString("name_vi"),
                rs.getString("description_vi"),
                rs.getInt("question_count")
            ));
    }

    @Override
    public Optional<DifficultyLevel> findDifficultyLevel(int level) {
        return jdbc.query("""
            SELECT d.level,
                   d.name_vi,
                   d.description_vi,
                   count(DISTINCT m.item_id) AS question_count
            FROM grammar_difficulty_level_version d
            JOIN dataset_active_release a ON a.release_id = d.release_id AND a.domain = 'grammar-toeic'
            LEFT JOIN grammar_membership m
              ON m.release_id = d.release_id
             AND m.mode = 'difficulty'
             AND m.difficulty_level = d.level
            WHERE d.level = :level
            GROUP BY d.level, d.name_vi, d.description_vi
            ORDER BY d.level
            """, Map.of("level", level), (rs, n) -> mapDifficultyLevel(
                rs.getInt("level"),
                rs.getString("name_vi"),
                rs.getString("description_vi"),
                rs.getInt("question_count")
            )).stream().findFirst();
    }

    @Override
    public List<GrammarCatalog.QuestionRef> difficultyQuestions(int level) {
        return jdbc.query("""
            SELECT DISTINCT m.item_id, min(m.order_index) AS ordering
            FROM grammar_membership m
            JOIN dataset_active_release a ON a.release_id = m.release_id AND a.domain = 'grammar-toeic'
            WHERE m.mode = 'difficulty'
              AND m.difficulty_level = :level
            GROUP BY m.item_id
            ORDER BY ordering, m.item_id
            """, Map.of("level", level), (rs, n) -> new GrammarCatalog.QuestionRef(
                rs.getObject("item_id", UUID.class),
                null
            ));
    }

    private static DifficultyLevel mapDifficultyLevel(
        int level,
        String nameVi,
        String descriptionVi,
        int questionCount
    ) {
        return new DifficultyLevel(
            level,
            difficultyCatalogId(level),
            nameVi,
            difficultyNameEn(level),
            descriptionVi,
            questionCount
        );
    }

    public static UUID difficultyCatalogId(int level) {
        return UUID.nameUUIDFromBytes(("grammar:difficulty:" + level).getBytes(StandardCharsets.UTF_8));
    }

    private static String difficultyNameEn(int level) {
        return switch (level) {
            case 1 -> "Easy";
            case 2 -> "Basic";
            case 3 -> "Intermediate";
            case 4 -> "Hard";
            case 5 -> "Very Hard";
            default -> "Level " + level;
        };
    }

    private String publishedQuery(String kind, boolean count) {
        String table = table(kind);
        String title = kind.equals("bank") ? "v.name" : "v.title_vi";
        String titleEn = kind.equals("bank") ? "v.name" : "v.title_en";
        String description = kind.equals("bank") ? "NULL::text" : "v.description_vi";
        String descriptionEn = kind.equals("bank") ? "NULL::text" : "v.description_en";
        String parent = kind.equals("subtopic") ? "v.topic_catalog_id" : "NULL::uuid";
        String iconExpr = kind.equals("topic") ? "v.icon" : "NULL::text";
        String difficultyExpr = kind.equals("subtopic") ? "v.difficulty_level" : "NULL::integer";
        String yearExpr = kind.equals("bank") ? "v.year" : "NULL::integer";
        String member = switch (kind) {
            case "topic" -> "topic_version_id";
            case "subtopic" -> "subtopic_version_id";
            default -> "bank_version_id";
        };
        boolean isSubtopic = "subtopic".equals(kind);

        String topicsCte = isSubtopic ? """
            published_topics AS (
                SELECT c.id,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'accessMode' ELSE c.access_mode END AS access_mode,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'requiredFeatureKey' ELSE c.required_feature_key END AS required_feature_key
                FROM grammar_topic_version v
                JOIN grammar_topic_catalog c ON c.id = v.catalog_id
                JOIN dataset_active_release a ON a.release_id = v.release_id
                LEFT JOIN content_document d ON d.namespace = 'grammar-topic' AND d.id = c.id
                    AND NOT EXISTS(SELECT 1 FROM content_source_binding b WHERE b.namespace = d.namespace AND b.document_id = d.id AND NOT b.enabled)
                LEFT JOIN content_publication p ON p.id = d.publication_id AND d.status = 'PUBLISHED'
                WHERE a.domain = 'grammar-toeic'
                  AND (
                      (d.id IS NOT NULL AND d.status = 'PUBLISHED' AND p.id IS NOT NULL)
                      OR ((d.id IS NULL OR (d.status = 'DRAFT' AND d.publication_id IS NULL)) AND c.publication_status = 'PUBLISHED')
                  )
                UNION ALL
                SELECT d.id,
                    p.content->>'accessMode' AS access_mode,
                    p.content->>'requiredFeatureKey' AS required_feature_key
                FROM content_document d
                JOIN content_publication p ON p.id = d.publication_id
                WHERE d.namespace = 'grammar-topic'
                  AND d.status = 'PUBLISHED'
                  AND NOT EXISTS(SELECT 1 FROM grammar_topic_version v JOIN dataset_active_release a ON a.release_id = v.release_id WHERE a.domain = 'grammar-toeic' AND v.catalog_id = d.id)
                  AND NOT EXISTS(SELECT 1 FROM content_source_binding off WHERE off.namespace = d.namespace AND off.document_id = d.id AND NOT off.enabled)
            ),
            """ : "";

        String selectClause = count
            ? "count(*)"
            : isSubtopic
                ? "c.id, c.title, c.title_en, c.description, c.description_en, c.parent_id, c.question_count, c.access_mode, c.required_feature_key, pt.access_mode AS parent_access_mode, pt.required_feature_key AS parent_required_feature_key, c.icon, c.ordering, c.difficulty_level, c.catalog_year"
                : "c.id, c.title, c.title_en, c.description, c.description_en, c.parent_id, c.question_count, c.access_mode, c.required_feature_key, NULL::varchar AS parent_access_mode, NULL::varchar AS parent_required_feature_key, c.icon, c.ordering, c.difficulty_level, c.catalog_year";

        String joinTopics = isSubtopic ? "JOIN published_topics pt ON pt.id = c.parent_id" : "";
        String orderClause = count ? "" : "ORDER BY c.ordering, c.id LIMIT :size OFFSET :offset";

        return """
            WITH %s published_catalogs AS (
                SELECT c.id,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'title' ELSE %s END AS title,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'titleEn' ELSE %s END AS title_en,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'description' ELSE %s END AS description,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'descriptionEn' ELSE %s END AS description_en,
                    CASE WHEN p.id IS NOT NULL THEN CAST(p.content->>'parentId' AS uuid) ELSE %s END AS parent_id,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'accessMode' ELSE c.access_mode END AS access_mode,
                    CASE WHEN p.id IS NOT NULL THEN p.content->>'requiredFeatureKey' ELSE c.required_feature_key END AS required_feature_key,
                    CASE WHEN p.id IS NOT NULL THEN jsonb_array_length(p.content->'questions')
                         ELSE (SELECT count(DISTINCT item_id) FROM grammar_membership m WHERE m.%s = v.id) END AS question_count,
                    CASE WHEN p.id IS NOT NULL THEN CAST(p.content->>'orderIndex' AS integer) ELSE v.order_index END AS ordering,
                    %s AS icon,
                    %s AS difficulty_level,
                    %s AS catalog_year
                FROM %s_version v
                JOIN %s_catalog c ON c.id = v.catalog_id
                JOIN dataset_active_release a ON a.release_id = v.release_id
                LEFT JOIN content_document d ON d.namespace = :ns AND d.id = c.id
                    AND NOT EXISTS(SELECT 1 FROM content_source_binding b WHERE b.namespace = d.namespace AND b.document_id = d.id AND NOT b.enabled)
                LEFT JOIN content_publication p ON p.id = d.publication_id AND d.status = 'PUBLISHED'
                WHERE a.domain = 'grammar-toeic'
                  AND (
                      (d.id IS NOT NULL AND d.status = 'PUBLISHED' AND p.id IS NOT NULL)
                      OR ((d.id IS NULL OR (d.status = 'DRAFT' AND d.publication_id IS NULL)) AND c.publication_status = 'PUBLISHED')
                  )
                UNION ALL
                SELECT d.id,
                    p.content->>'title' AS title,
                    p.content->>'titleEn' AS title_en,
                    p.content->>'description' AS description,
                    p.content->>'descriptionEn' AS description_en,
                    CAST(p.content->>'parentId' AS uuid) AS parent_id,
                    p.content->>'accessMode' AS access_mode,
                    p.content->>'requiredFeatureKey' AS required_feature_key,
                    jsonb_array_length(p.content->'questions') AS question_count,
                    CAST(p.content->>'orderIndex' AS integer) AS ordering,
                    NULL::text AS icon,
                    NULL::integer AS difficulty_level,
                    NULL::integer AS catalog_year
                FROM content_document d
                JOIN content_publication p ON p.id = d.publication_id
                WHERE d.namespace = :ns
                  AND d.status = 'PUBLISHED'
                  AND NOT EXISTS(SELECT 1 FROM %s_version v JOIN dataset_active_release a ON a.release_id = v.release_id WHERE a.domain = 'grammar-toeic' AND v.catalog_id = d.id)
                  AND NOT EXISTS(SELECT 1 FROM content_source_binding off WHERE off.namespace = d.namespace AND off.document_id = d.id AND NOT off.enabled)
            )
            SELECT %s
            FROM published_catalogs c
            %s
            WHERE (CAST(:parent AS uuid) IS NULL OR c.parent_id = :parent)
            %s
            """.formatted(
            topicsCte, title, titleEn, description, descriptionEn, parent, member,
            iconExpr, difficultyExpr, yearExpr, table, table, table,
            selectClause, joinTopics, orderClause
        );
    }

    private MapSqlParameterSource publishedParameters(String kind, UUID parentId, int page, int size) {
        return new MapSqlParameterSource()
            .addValue("ns", "grammar-" + kind)
            .addValue("parent", parentId, Types.OTHER)
            .addValue("size", size)
            .addValue("offset", page * size);
    }

    private String catalogQuery(String kind,boolean count) {
        String table=table(kind), title=kind.equals("bank")?"v.name":"v.title_vi", titleEn=kind.equals("bank")?"v.name":"v.title_en", parent=kind.equals("subtopic")?"v.topic_catalog_id":"NULL::uuid";
        String member=switch(kind){case "topic"->"topic_version_id";case "subtopic"->"subtopic_version_id";default->"bank_version_id";};

        return """
            WITH catalogs AS (
            SELECT c.id,COALESCE(d.draft->>'title',%s) AS title,COALESCE(d.draft->>'titleEn',%s) AS title_en,COALESCE(CAST(d.draft->>'parentId' AS uuid),%s) AS parent_id,
                COALESCE(NULLIF(d.status,'DRAFT'),c.publication_status) AS status,COALESCE(d.draft->>'accessMode',c.access_mode) AS access_mode,
                CASE WHEN d.id IS NOT NULL THEN jsonb_array_length(d.draft->'questions')
                  ELSE (SELECT count(DISTINCT item_id) FROM grammar_membership m WHERE m.%s=v.id) END AS question_count,
                COALESCE(CAST(d.draft->>'orderIndex' AS integer),v.order_index) AS ordering
            FROM %s_version v JOIN %s_catalog c ON c.id=v.catalog_id JOIN dataset_active_release a ON a.release_id=v.release_id
            LEFT JOIN content_document d ON d.namespace=:ns AND d.id=c.id AND NOT EXISTS(SELECT 1 FROM content_source_binding b WHERE b.namespace=d.namespace AND b.document_id=d.id AND NOT b.enabled) WHERE a.domain='grammar-toeic'
            UNION ALL SELECT d.id,d.draft->>'title',d.draft->>'titleEn',CAST(d.draft->>'parentId' AS uuid),d.status,d.draft->>'accessMode',jsonb_array_length(d.draft->'questions'),CAST(d.draft->>'orderIndex' AS integer)
            FROM content_document d WHERE d.namespace=:ns AND NOT EXISTS(SELECT 1 FROM %s_version v JOIN dataset_active_release a ON a.release_id=v.release_id WHERE a.domain='grammar-toeic' AND v.catalog_id=d.id) AND NOT EXISTS(SELECT 1 FROM content_source_binding off WHERE off.namespace=d.namespace AND off.document_id=d.id AND NOT off.enabled)
            ) SELECT %s FROM catalogs WHERE (:q='' OR title ILIKE :pattern)
                AND (CAST(:parent AS uuid) IS NULL OR parent_id=:parent) AND (:status='' OR status=:status) AND (:access='' OR access_mode=:access)
            %s
            """ .formatted(title,titleEn,parent,member,table,table,table, count ? "count(*)" : "*", count ? "" : "ORDER BY ordering,id LIMIT :size OFFSET :offset").replace("(:q='' OR title ILIKE :pattern)", "(:q='' OR title ILIKE :pattern OR title_en ILIKE :pattern)");
    }
    private MapSqlParameterSource parameters(String kind,String query,UUID parentId,String status,String access,int page,int size) {
        return new MapSqlParameterSource().addValue("ns","grammar-"+kind)
            .addValue("access",access).addValue("status",status).addValue("q",query).addValue("pattern","%"+query+"%").addValue("parent",parentId).addValue("size",size).addValue("offset",page*size);
    }

}
